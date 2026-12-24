# CLAUDE.md

## Project overview

Telegram Mini App / Web App: a VIP streaming app for Chinese donghua/anime (Khmer audience).
Brand (legacy): "NINT ANIME / NINTPLEX". Backend: Supabase (auth, DB, edge functions, storage).
Payment: KHQR (ABA Bakong) + ABA PayWay gateway, admin-reviewed screenshots.
Content: shows, episodes, streaming via signed URLs (episode-stream edge fn).
Admin panel: content management, payment review, users, announcements, subscriptions.

## Tech stack

- Frontend: React 18 + TypeScript, Vite 5, Tailwind CSS 3
- Backend: Supabase (Postgres + Edge Functions in Deno/TS + Storage)
- Payments: bakong-khqr, qrcode, jsqr
- Video: hls.js
- Icons: lucide-react
- Deploy: Vercel (vercel.json), Supabase functions

## Key folders

- `src/` — React app
  - `src/App.tsx` — root state machine (screens)
  - `src/components/` — 45 components (HomeScreen, ShowDetailScreen, VideoPlayerScreen, AdminScreen, SubscriptionModal, etc.)
  - `src/lib/` — api, auth, supabase client, types, translations (appTranslations.ts), playback, subscription, moviePurchase, telegram, etc.
  - `src/lib/supabase/supabaseClient.ts`
- `supabase/functions/` — 20+ edge functions (aba-*, bakong-verify, episode-stream, notify-*, telegram-*, etc.)
- `database/` — SQL addition scripts (schema migrations)
- `public/` — static assets (logos, posters, manifest, checkout-theme.css, pay/)
- `tools/` — python relay, setup docs
- `design/` — design assets

## Run & build

- Dev: `npm run dev` (vite)
- Build: `npm run build` (vite build)
- Lint: `npm run lint`
- Typecheck: `npm run typecheck` (tsc --noEmit -p tsconfig.app.json)
- Preview: `npm run preview`

Env: `.env` (Supabase URL/keys) — not committed.

## Status: done vs remaining

Done (recent git history):
- VIP subscription flow (4 tiers $3/$5/$8/$27), KHQR payment, admin review
- ABA PayWay gateway integration (auto-confirm)
- Movie purchases (standalone $1 movies) with expiry
- Telegram admin bot, auto-post, notifications
- Playback gating on server, episode-stream signed URLs
- Watch guard / suspicious activity / blocked users
- Referral, bonus spin, lucky draw
- Home screen v30, theme v27 (Obsidian dark)
- Desktop blocked / copyright blocked screens
- Admin panel mobile door, roles, sessions

Remaining / open:
- KHQR auto-decode reliability (manual paste fallback added)
- Legacy "NINTPLEX/NINT ANIME" branding still pervasive → rebrand to "Anajak Donghua" (planned)
- Asset replacement (posters/banners) pending
- Some DB rows reference old nintanime.com media URLs

## Rules

- Always answer and explain in Khmer (កូដ និងពាក្យបច្ចេកទេសទុកជាអង់គ្លេស).
- Code identifiers, errors, file paths, commands stay in original form.
- Do not commit secrets (.env, .session, run-relay.*).
- Keep edits focused; verify with typecheck + lint.
