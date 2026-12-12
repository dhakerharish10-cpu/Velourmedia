# Project memory

## Product intent & audience

- Creator marketplace: creators publish content/packs gated by KYC; visitors can browse and buy. Two roles: creators (KYC required to upload) and admins (bypass gate).
- Homepage serves as a public digital storefront; trending/featured content must be visible to unauthenticated visitors.

## Brand personality & voice

- Professional, clean storefront presentation; dark/modern aesthetic; production-quality, non-cookie-cutter.

## Visual design & UX direction

- Stack: Vite + React (JSX), Tailwind CSS, hooks, Lucide React icons; no extra UI/theme/icon packages unless requested.
- Homepage layout: dark zinc/indigo storefront, numbered sections (hero → stats → trending → how it works → … → footer).
- Trending Content section: responsive grid (4 across desktop), card = cover image (aspect-ratio), title, 1-line truncated description, price tag, creator display name, "Unlock"/"View Pack" button → checkout/detail page.
- Strictly no stats/analytics on public cards (no views, sales, purchases, earnings, emails).
- Subtle loading skeletons; hide section gracefully when empty.

## Decisions, constraints & rationale

- KYC: `profiles.kyc_status` has no DB check constraint; admin approval writes `'approved'`; upload gate in `src/components/UploadContent.tsx` accepts both `'verified'` and `'approved'`; admins always see upload form. All current profiles are `'not_submitted'`.
- Creator emails live only in `auth.users` (private), not public tables; emails must never be exposed on the public frontend.
- Trending Content is now fully database-managed: new private table `public.trending_whitelist` (id uuid pk default gen_random_uuid(), email text unique not null, created_at timestamptz default now()). RLS enabled and public grants revoked — only the server-side RPC reads it.
- Trending RPC is a no-argument `SECURITY DEFINER` function that joins whitelist to `auth.users` case-insensitively, includes published posts from whitelisted accounts plus their linked sub-creator profiles, and returns only public storefront fields (title, description, price, cover, display name). Replaced the old parameter-based RPC, which also fixed a 404 from a signature mismatch in the public API cache.
- Hardcoded `FEATURED_TRENDING_EMAILS` frontend constant removed; no Admin Panel UI for whitelist management — user manages rows directly via Supabase SQL Editor (INSERT/DELETE).
- Whitelist seeded with `dhakadavi04@gmail.com` (account still doesn't exist), so the section stays hidden until that account exists and publishes.
- Build passes after all changes; frontend trending change builds clean.

## Open questions & assumptions

- Standardize `kyc_status` values (`'not_submitted'`/`'unverified'`/`'pending'`/`'verified'`/`'approved'`)? Add DB check constraint? Make `'approved'` or `'verified'` canonical?
- Confirm intended whitelisted email — `dhakadavi04@gmail.com` doesn't exist in the DB; may need adding via SQL once account exists or swapping to an existing account.
- Sub-creator profile linking mechanism not yet confirmed; assumed linked profiles route through the same whitelisted email check in the RPC.