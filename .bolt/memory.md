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
- Trending section filters by uploader email via a frontend constant list (`FEATURED_TRENDING_EMAILS`, currently `dhakadavi04@gmail.com`) — no Admin Panel UI changes.
- A lightweight public Supabase RPC checks the whitelist server-side and returns only published posts (title, description, price, cover, display name) — sorted by `created_at` desc, limit ~8.
- Whitelisted email has no account yet (closest existing: `lokeshdhakad9991@gmail.com`, `lokeshdhakad9995@gmail.com`); section is hidden until that account exists/publishes.
- Build passes after KYC gate change; frontend trending change builds clean.

## Open questions & assumptions

- Standardize `kyc_status` values (`'not_submitted'`/`'unverified'`/`'pending'`/`'verified'`/`'approved'`)? Add DB check constraint? Make `'approved'` or `'verified'` canonical?
- Confirm intended whitelisted email — user asked for `dhakadavi04@gmail.com` but it doesn't exist in the DB; may need swapping to an existing account.
- "Sub-creators/profiles linked to that account": assumed linked profiles route through the same whitelisted email check; linking mechanism not yet confirmed.