# Project memory

## Product intent & audience

- Creator marketplace: creators publish content/packs gated by KYC; visitors browse and buy. Two roles: creators (KYC required to upload) and admins (bypass gate).
- Homepage is a public digital storefront; trending/featured content must be visible to unauthenticated visitors.

## Brand personality & voice

- Professional, clean storefront presentation; dark/modern aesthetic; production-quality, non-cookie-cutter.

## Visual design & UX direction

- Stack: Vite + React (JSX), Tailwind CSS, hooks, Lucide React icons; no extra UI/theme/icon packages unless requested.
- Homepage layout: dark zinc/indigo storefront, numbered sections (hero → stats → trending → how it works → … → footer).
- Trending Content: responsive grid (4 across desktop), card = cover image (aspect-ratio), title, 1-line truncated description, price tag, creator display name, "Unlock"/"View Pack" button → checkout/detail page.
- Strictly no stats/analytics on public cards (no views, sales, purchases, earnings, emails).
- Subtle loading skeletons; hide section gracefully when empty.

## Decisions, constraints & rationale

- KYC: `profiles.kyc_status` has no DB check constraint; admin approval writes `'approved'`; upload gate in `src/components/UploadContent.tsx` accepts both `'verified'` and `'approved'`; admins always see upload form. All current profiles are `'not_submitted'`.
- Creator emails live only in `auth.users` (private); emails must never be exposed on the public frontend.
- Trending Content is fully database-managed via a private `public.trending_whitelist` table (email unique) — RLS enabled, public grants revoked; only the server-side RPC reads it.
- Trending RPC `public.get_trending_public_content()` is a no-argument `SECURITY DEFINER` function: joins whitelist to `auth.users` case-insensitively (via `profiles.owner_id`), includes published, non-private posts from whitelisted accounts plus sub-creator profiles, returns only public storefront fields, newest first, LIMIT 8. Executable by anon + authenticated. Replaced an older parameter-based RPC (fixed 404 from signature mismatch in the public API cache). RPC ends with `NOTIFY pgrst, 'reload schema'` so it's immediately callable.
- Migration script is idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `ON CONFLICT DO NOTHING` seed) and assumes production schema matches (content: `creator_id`, `is_published`, `is_private`, `thumbnail_url`, `media_url`, `media_type`; profiles: `owner_id`, `display_name`, `username`).
- Hardcoded `FEATURED_TRENDING_EMAILS` frontend constant removed; no Admin Panel UI — user manages whitelist rows directly via Supabase SQL Editor (INSERT/DELETE).
- Whitelist seeded with `dhakadavi04@gmail.com` (account doesn't exist yet); section stays hidden until that account exists and publishes.
- Build passes after all changes.

## Open questions & assumptions

- Standardize `kyc_status` values (`'not_submitted'`/`'unverified'`/`'pending'`/`'verified'`/`'approved'`)? Add DB check constraint? Canonical value: `'approved'` or `'verified'`?
- Confirm intended whitelisted email — `dhakadavi04@gmail.com` doesn't exist in the DB; may need swapping to an existing account or adding once created.
- Sub-creator profile linking mechanism not yet confirmed; assumed linked profiles route through `profiles.owner_id` → whitelisted email check in the RPC.
- Production schema assumed identical to dev (same migration history); unverified.