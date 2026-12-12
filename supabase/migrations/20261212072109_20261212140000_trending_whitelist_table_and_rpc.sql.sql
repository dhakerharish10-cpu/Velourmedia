/*
# Manage Trending Content whitelist in the database

1. New Tables
- `trending_whitelist`
  - `id` (uuid, primary key, default gen_random_uuid())
  - `email` (text, unique, not null) — creator account email whose published packs appear in the homepage Trending section
  - `created_at` (timestamptz, default now())

2. Security
- RLS enabled on `trending_whitelist` with NO policies and NO grants: public visitors (anon/authenticated)
  cannot read, insert, update, or delete rows — the email list stays fully private.
- Only the SECURITY DEFINER function `get_trending_public_content()` reads the table server-side.

3. Modified Functions
- `get_trending_public_content()` — now takes NO arguments. Instead of a caller-supplied email array,
  it joins `trending_whitelist` against `auth.users` (case-insensitive) to decide which creators'
  published, non-private content is featured. Includes sub-creator profiles (profiles.owner_id).
  Returns only public storefront fields (title, description, price, cover, display name, username) —
  never emails, views, sales, or earnings. Ordered newest first, limited to 8.
  Recreated without parameters so the old broken (p_emails) signature is replaced.

4. Data
- Seeds the current whitelist entry: 'dhakadavi04@gmail.com' (idempotent).

5. Notes
- Whitelist is managed directly in Supabase SQL Editor: INSERT/DELETE rows in `trending_whitelist`.
- `NOTIFY pgrst, 'reload schema'` refreshes the Data API cache so the new zero-argument
  function signature is picked up immediately.
*/

CREATE TABLE IF NOT EXISTS public.trending_whitelist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trending_whitelist ENABLE ROW LEVEL SECURITY;

-- No policies, no grants: deny-by-default for anon/authenticated. service_role bypasses RLS.

INSERT INTO public.trending_whitelist (email)
VALUES ('dhakadavi04@gmail.com')
ON CONFLICT (email) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_trending_public_content()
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
        AND lower(u.email) IN (SELECT lower(email) FROM trending_whitelist)
    )
  ORDER BY c.created_at DESC
  LIMIT 8;
$$;

REVOKE EXECUTE ON FUNCTION public.get_trending_public_content() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trending_public_content() TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
