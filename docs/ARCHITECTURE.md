# Drops — architecture (binding for every builder)

Chosen after an independent comparison of four stacks (Next+Supabase, Vite+Supabase, Vite+Convex, Cloudflare). Read `docs/SPEC.md` for the product, `docs/DESIGN.md` for the look (when present), `AGENTS.md` for Next 16 notes.

## Stack
- Next.js 16 (App Router, TypeScript strict, Tailwind v4), React 19, pnpm. Read `node_modules/next/dist/docs/` before using an API you are unsure about: Next 16 uses `proxy.ts` (not `middleware.ts`).
- Supabase Free, region eu-central-1: Postgres, Auth, Realtime. Two projects: **staging** (previews, Playwright, local dev) and **prod**. New API keys: `sb_publishable_…` (browser) and `sb_secret_…` (server only). Use `@supabase/ssr` + `supabase.auth.getClaims()` on the server.
- Vercel Hobby, region `fra1` (`vercel.json`). Deploys only by the coordinator from the CLI.
- Claude API (server-side only, `@anthropic-ai/sdk`): Haiku for fast/cheap calls, Sonnet for drafting and summaries. Load the `claude-api` skill before writing AI code.
- Client data: supabase-js + TanStack Query (optimistic likes/votes, skeletons). Heavy client tools (three.js, canvas/MediaRecorder, WebAudio, maps) load with `dynamic(..., { ssr: false })`.

## Auth (designed for 30 judges signing up from one venue IP)
- Sign-up: `POST /api/auth/signup` (route handler) → `auth.admin.createUser({ email, password, email_confirm: true, user_metadata })` with the secret key, creates the profile row, then the **browser** calls `signInWithPassword` (token bucket, per-IP, generous).
- One-tap join: `POST /api/auth/guest` → server creates a user with a generated handle, synthetic email `<handle>@guest.drops.local` and a random password, returns them once; the browser signs in and keeps them; "Secure your account" later updates email + password. Never use Supabase anonymous sign-ins (30/hour/IP).
- Auth rate limits raised through the Management API by the coordinator. Pre-created demo accounts exist as a labelled fallback.

## Database rules
- One migration per change in `supabase/migrations/<timestamp>_<name>.sql`, always as a unit: CREATE TABLE → GRANT to `anon, authenticated, service_role` as appropriate → `ENABLE ROW LEVEL SECURITY` → policies. Additive only.
- Writes that touch several rows or enforce rules go through Postgres functions (RPC), e.g. `cast_vote`, `toggle_like`, `toggle_follow`, `add_comment`, `create_entry` (sets root_id/generation from parent), `close_drop`, `mark_made_real` (credits split + notifications). Counters are maintained inside these functions, not by the client.
- Insights read from materialized views / RPCs refreshed after seeding and periodically; never aggregate raw rows per request in the browser. Minimum bucket of 5.
- After the foundation phase only the coordinator applies migrations (`supabase db push`) and regenerates types (`src/lib/database.types.ts`). Builders write migration files and say so in their report.
- `scripts/check-security.mjs`: fails if any public table lacks RLS or grants, or if `sb_secret` / the service key appears in client code or a `NEXT_PUBLIC_` variable.

## Realtime (the live vote must never fail)
- Votes go through `cast_vote`, which updates a `drop_tallies` row. Phones do NOT subscribe to vote events. The Drop page and the projector view subscribe to one coalesced broadcast per Drop (≤ 2 messages/s). If the channel drops, they poll an RPC every 1–2 s and show "live" / "polling" honestly.
- Per-user notifications on a private channel per user; toast on arrival.

## Folders and ownership (parallel builders work in their own git worktree and only in their area)
- `src/app/(app)/…` routes; `src/components/ui/` design-system primitives; `src/components/social/` feed, cards, comments, follows, profile, inbox; `src/drops/` Drop engine (`registry.ts`, `types/<key>/`), Drop page, create sheet, remix tree, close/made-real; `src/insights/` dashboard, charts, taste map; `src/ai/` Claude calls, rate limits, moderation; `src/clip/` 9:16 promo clip engine; `src/lib/` supabase clients, query helpers, utils; `supabase/` migrations, seed SQL; `scripts/` seed, checks; `docs/`.
- Shared files (`registry.ts`, nav, `package.json`, migrations) change only through small, clearly reported edits; the coordinator merges.

## Quality bar
- Every screen at 390 px first; no console errors; no placeholder text; loading skeletons and empty states everywhere; `data-testid` per SPEC §11.
- `pnpm typecheck && pnpm lint && pnpm build` pass before you report done.
- Never commit `.env*`. Never log secrets.

## AI spend guard (the API key has no provider-side limit: the code is the limit)
- Every Claude call goes through ONE server module `src/ai/client.ts`. Nothing else imports `@anthropic-ai/sdk`.
- Before each call: check the kill switch `AI_ENABLED` (env, default on), the global budget and the per-user limits; after each call: write `ai_calls` (user_id, feature, model, tokens_in, tokens_out, cost_usd computed from a price table in code).
- Hard caps, enforced in Postgres (one RPC that sums `ai_calls.cost_usd` and reserves a slot atomically): global total ≤ $60 for the whole event, global ≤ $20 per calendar day, per user ≤ 30 calls/day and ≤ 6 calls/minute, guests ≤ 10 calls/day. Any cap hit → the feature says "Spark is resting — you can keep creating" and the product keeps working.
- `max_tokens` set on every call (Spark ≤ 400, drafting ≤ 900, moderation ≤ 50, verdict ≤ 600). Haiku by default; Sonnet only for Open-a-Drop drafting and the insights verdict. Cache identical moderation results by text hash.
- Calls require a signed-in user (guests included); no unauthenticated AI endpoint. `scripts/ai-spend.mjs` prints spend so far (the coordinator checks it at every gate).
