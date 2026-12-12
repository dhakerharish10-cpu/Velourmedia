/*
# Public trending content RPC for the homepage

1. Purpose
- The homepage shows a public "Trending Content" storefront section to visitors who are not logged in.
- Trending items are filtered strictly by a whitelist of creator account emails (currently 'dhakadavi04@gmail.com').
- Creator emails are stored only in the private auth.users table, so the frontend cannot filter by email
  directly without exposing private data. This SECURITY DEFINER function does the filtering server-side.

2. New Functions
- `get_trending_public_content(p_emails text[])`
  - Returns published, non-private content (id, title, description, price, thumbnail_url, media_url,
    media_type, created_at, display_name, username) for every profile whose owning account's email
    (auth.users.email, case-insensitive) is in the provided whitelist. Includes sub-creator profiles
    linked to the account via profiles.owner_id.
  - Ordered by newest first (created_at DESC), limited to 8 rows.
  - SECURITY DEFINER with a fixed search_path so it can read auth.users without exposing emails.
  - Never returns email addresses or any analytics/counters.

3. Security
- EXECUTE granted to anon and authenticated: the section is public by design. The caller only supplies
  the whitelist emails (already public in the frontend constant); no email data is returned.
- RLS is bypassed inside the function by design, but the row filter is hard-coded to
  is_published = true AND is_private = false, so only public storefront items are returned.
*/

CREATE OR REPLACE FUNCTION get_trending_public_content(p_emails text[])
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  price numeric,
  thumbnail_url text,
  media_url text,
  media_type text,
  created_at timestamptz,
  display_name text,
  username text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.title,
    c.description,
    c.price,
    c.thumbnail_url,
    c.media_url,
    c.media_type,
    c.created_at,
    prof.display_name,
    prof.username
  FROM content c
  JOIN profiles prof ON prof.id = c.creator_id
  WHERE c.is_published = true
    AND (c.is_private = false OR c.is_private IS NULL)
    AND EXISTS (
      SELECT 1
      FROM auth.users u
      WHERE u.id = prof.owner_id
        AND lower(u.email) = ANY (SELECT lower(e) FROM unnest(p_emails) AS e)
    )
  ORDER BY c.created_at DESC
  LIMIT 8;
$$;

REVOKE EXECUTE ON FUNCTION get_trending_public_content(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_trending_public_content(text[]) TO anon, authenticated;
