# Assignment Divider

A mobile-first PWA for university students in Malaysia. Sign in with Google,
enter your weekly timetable once, paste an assignment brief — an AI model
**reads** the brief and returns structured JSON (deliverables, due dates,
rubric, steps with hour estimates), and plain, fully-tested TypeScript code
schedules each step into your real free time, working backward from each due
date. Tick sessions off, move them, and re-plan when you fall behind.

## Tech stack

- [Next.js](https://nextjs.org) 16 (App Router, TypeScript strict, `src/`)
- [Tailwind CSS](https://tailwindcss.com)
- [Supabase](https://supabase.com) — Postgres + Auth (Google sign-in) via
  `@supabase/ssr`, Row Level Security on every table
- [Zod](https://zod.dev), [date-fns](https://date-fns.org), [Vitest](https://vitest.dev)
- Deployed on [Cloudflare Workers](https://workers.cloudflare.com) via
  [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) (free plan,
  no spin-down)

## Local development

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase values
npm run dev                  # http://localhost:3000
```

Verification commands (all must pass before any stage is considered done):

```bash
npm run lint
npm run test
npm run build
```

### Environment variables

| Variable | Where | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | From Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | The "anon public" key. Never the service role key. |
| `OPENROUTER_API_KEY` | server only | Used from Stage 4 |
| `OPENROUTER_BASE_URL` | server only | `https://openrouter.ai/api/v1` |
| `OPENROUTER_MODEL` | server only | e.g. `baidu/ernie-5.5-flash-preview:free` |
| `OPENROUTER_FALLBACK_MODEL` | server only | Optional second model |
| `OPENROUTER_DENY_TRAINING` | server only | `true` adds `data_collection: "deny"` |
| `AI_DAILY_LIMIT_PER_USER` | server only | Default 10 |

`.env.local` is git-ignored. Never commit real keys.

## Manual setup (Supabase + Google + Cloudflare)

You only do this once. Detailed click-by-click steps are maintained in
[PROGRESS.md](PROGRESS.md) ("Owner manual steps"). Summary:

1. **Create a Supabase project** (free plan, region near Malaysia).
2. **Run the schema**: open the Supabase **SQL Editor**, paste
   `supabase/schema.sql`, click **Run**. This creates `timetables`, `plans`
   and `ai_usage` with owner-scoped Row Level Security.
3. **Enable the Google provider** in Supabase (Authentication → Sign In /
   Providers → Google). This needs an OAuth **Web client** in
   [Google Cloud](https://console.cloud.google.com) with the authorised
   redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`; paste
   the client ID and secret back into Supabase. Add yourself (and your
   coursemate) as OAuth consent-screen **test users**.
4. **Set Auth URLs** in Supabase (Authentication → URL Configuration):
   Site URL and Redirect URLs for `http://localhost:3000/**` and your
   Cloudflare domain.
5. **Deploy to Cloudflare Workers**: push this repo to GitHub, then in the
   Cloudflare dashboard (Workers & Pages → Create → Import a repository)
   connect the repo. Set the environment variables (see
   "Deploying to Cloudflare" below) and let Workers Builds deploy on every
   push. Alternatively, from a machine with `wrangler` logged in:
   `npm run deploy`.
6. **On your phone**: open the `https://assignment-divider.<your-subdomain>.workers.dev`
   link, sign in, and use the browser's "Add to Home screen" to install it
   as a PWA.

### Deploying to Cloudflare

- The app is converted for Workers by
  [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare)
  (`wrangler.jsonc`, `open-next.config.ts`). Local development stays plain
  `npm run dev`; `npm run preview` runs the real Workers runtime locally.
- Verified: the built Worker is ~1.8 MiB gzipped (the free-plan limit is
  3 MiB), and `src/proxy.ts` (session refresh) is supported experimentally
  by the adapter.
- `NEXT_PUBLIC_*` variables are **build-time** (inlined into the browser
  bundle): set them as *Build variables* in Workers Builds settings.
  Server-only variables (`OPENROUTER_API_KEY` etc.) are runtime *Variables
  and Secrets* in the Worker's settings.
- The AI route waits up to ~55 s on the OpenRouter fetch — fine on Workers,
  where the limit is CPU time, not wall-clock time.

## Database design

`plans` and `timetables` are small per-user **jsonb documents** that are
always read and written whole (validated with Zod in the app), which keeps
re-planning atomic — one upsert. `ai_usage` counts daily AI requests per user
and deliberately has **no update/delete policy**, so users cannot reset their
own limit. `anon` has no privileges at all. See `supabase/schema.sql`.

## Privacy

- The brief you paste is sent to OpenRouter to be read, and is **never
  stored** — not in the database, not in logs, not in analytics (there are
  no analytics, trackers or ads).
- Only your plans and timetable are stored, in your own Supabase account,
  isolated by Row Level Security.
- Only the Supabase URL and anon key reach the browser. The OpenRouter key
  stays on the server.

## Known limits (version 1)

- Supabase free projects pause after a week of inactivity and have no
  automatic backups — use the Export button (Stage 6) as your backup.
- Free OpenRouter models can be slow or rate limited; the app degrades
  gracefully to manual mode.
- No reminders or push notifications. No offline mode (PWA without a service
  worker). No mandatory breaks between study sessions.
