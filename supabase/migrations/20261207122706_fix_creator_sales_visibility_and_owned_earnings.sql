/*
# Fix creator sales visibility + owned-creators earnings aggregate

1. Problem
- Sales counts showed 0 while dollar earnings updated: the `purchases` SELECT
  policy only allowed buyers to read their own rows, so a creator could never
  read purchases of their own content (RLS silently returned zero rows). The
  `creator_earnings` view is SECURITY INVOKER and inherits that same block.
- `transactions` had the same gap for persona profiles: the creator-side read
  matched only `creator_id = auth.uid()`, but persona sales carry the persona
  profile id as `creator_id`, whose `owner_id` is the logged-in account.

2. Changes
- New SELECT policy on `purchases`: creators (the logged-in account or any
  profile it owns via `owner_id`) can read purchase rows for content they own.
- `select_own_transactions` on `transactions` rewritten to also allow reading
  rows whose `creator_id` is a profile owned by the caller (owner_id = auth.uid()).
- New SECURITY DEFINER function `get_owned_creators_earnings()` returning one
  aggregate row across ALL creator profiles owned by the caller
  (profiles where id = auth.uid() OR owner_id = auth.uid()):
  - creator_count: number of owned creator profiles
  - total_sales: completed/active purchases plus transactions not already
    represented by a purchase (deduplicated by payment_id)
  - total_earnings: net creator earnings across those sales
  - pending_balance: net earnings from sales in the last 7 days
  - available_balance: net earnings older than 7 days, minus successful and
    in-flight payouts across all owned profiles (floored at 0)

3. Security
- The function derives the caller from auth.uid(), never from a parameter,
  and raises if unauthenticated. It is SECURITY DEFINER only so it can sum
  purchase rows the caller owns indirectly; all inputs are server-derived.
- EXECUTE revoked from PUBLIC/anon, granted to authenticated only.
- No data is modified; payment, webhook, and access-link flows are untouched.
*/

-- 1. Creators can read purchases of their own content (direct or owned persona)
DROP POLICY IF EXISTS "creator_read_content_purchases" ON purchases;
CREATE POLICY "creator_read_content_purchases"
ON purchases FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM content c
    JOIN profiles p ON p.id = c.creator_id
    WHERE c.id = purchases.content_id
      AND (p.id = auth.uid() OR p.owner_id = auth.uid())
  )
);

-- 2. Creator-side transaction reads extend to owned persona profiles
DROP POLICY IF EXISTS "select_own_transactions" ON transactions;
CREATE POLICY "select_own_transactions"
ON transactions FOR SELECT
TO authenticated
USING (
  auth.uid() = buyer_id
  OR auth.uid() = creator_id
  OR EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = transactions.creator_id
      AND p.owner_id = auth.uid()
  )
);

-- 3. Overall (all owned creators combined) earnings aggregate
CREATE OR REPLACE FUNCTION get_owned_creators_earnings()
RETURNS TABLE (
  creator_count bigint,
  total_sales bigint,
  total_earnings numeric,
  pending_balance numeric,
  available_balance numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  WITH owned AS (
    SELECT id FROM profiles WHERE id = v_uid OR owner_id = v_uid
  ),
  pur AS (
    SELECT
      p.payment_id,
      p.net_to_creator AS net,
      p.created_at
    FROM purchases p
    JOIN content c ON c.id = p.content_id
    WHERE c.creator_id IN (SELECT id FROM owned)
      AND p.status IN ('active', 'completed')
  ),
  tx AS (
    SELECT
      t.payment_id,
      COALESCE(NULLIF(t.creator_earnings, 0), ROUND(t.amount * 0.7 * 100) / 100) AS net,
      t.created_at
    FROM transactions t
    WHERE t.creator_id IN (SELECT id FROM owned)
      AND t.status = 'succeeded'
      AND NOT EXISTS (
        SELECT 1 FROM pur WHERE pur.payment_id = t.payment_id
      )
  ),
  all_sales AS (
    SELECT net, created_at FROM pur
    UNION ALL
    SELECT net, created_at FROM tx
  ),
  payouts_agg AS (
    SELECT
      COALESCE(SUM(amount_usd) FILTER (WHERE status = 'success'), 0) AS paid_out,
      COALESCE(SUM(amount_usd) FILTER (WHERE status IN ('pending', 'processing')), 0) AS pending_payouts
    FROM payouts
    WHERE profile_id IN (SELECT id FROM owned)
  )
  SELECT
    (SELECT COUNT(*) FROM owned),
    (SELECT COUNT(*) FROM all_sales),
    (SELECT COALESCE(SUM(net), 0) FROM all_sales),
    (SELECT COALESCE(SUM(net), 0) FROM all_sales WHERE created_at >= NOW() - INTERVAL '7 days'),
    GREATEST(
      0,
      (SELECT COALESCE(SUM(net), 0) FROM all_sales WHERE created_at < NOW() - INTERVAL '7 days')
        - (SELECT paid_out FROM payouts_agg)
        - (SELECT pending_payouts FROM payouts_agg)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION get_owned_creators_earnings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_owned_creators_earnings() TO authenticated;
