# AGENTS.md — PlanDulu

Rules every coding session must start with. Condensed from the handover
document (sections 1–3), which remains the single source of truth.

## Product (one line)
Mobile-first PWA for Malaysian university students: paste an assignment brief,
an AI reads it and returns JSON, and plain TypeScript code schedules the work
into the student's real free time, backward from each due date.

## Hard rules
- The AI only **reads** the brief and returns JSON. It never writes any part
  of an assignment and never suggests topics, companies, arguments or content.
  All scheduling is plain code.
- The only AI provider the deployed app may call is **OpenRouter**. Never call
  ILMU or any other provider from the app.
- The pasted brief text is **never stored** (database, logs, analytics) and is
  never logged.
- No analytics, tracking or ads.
- No keys in browser code. Only `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the browser. **Never use the
  Supabase service role key anywhere.**
- English UI only. Dates display as "Fri 18 Dec", times as "2:00 pm".
  Timezone Asia/Kuala_Lumpur (UTC+8, no DST). Storage format: dates as
  `YYYY-MM-DD` strings, times as `HH:MM` (24-hour) strings, local Malaysian
  time.
- Never put secrets in the repo, in logs or in chat. Never print an
  environment variable value.

## Definition of done
A live HTTPS URL where the owner can sign in on a phone, add the app to the
home screen, set a timetable, paste the 18 December 2026 brief, review it, and
see a schedule with real time slots. Sessions tickable, movable, re-plannable.
A second account cannot see the first account's data. Backup export/import
works. All tests pass and `npm run build` succeeds.

## Stack and conventions
- Next.js (App Router, TypeScript strict, `src/` directory), Tailwind CSS,
  deployed on **Vercel** (the owner moved off the Cloudflare Workers plan on
  2026-12-08; deploys happen by pushing to GitHub — the Vercel CLI is not
  logged in locally. The code is plain Next.js — nothing host-specific; the
  leftover `wrangler.jsonc` / `open-next.config.ts` and the npm
  `deploy`/`upload`/`preview` scripts are unused Cloudflare remnants).
  **Next.js 16: the middleware file is `src/proxy.ts` (not
  `middleware.ts`).**
- Supabase: Postgres + Auth (Google sign-in) via `@supabase/ssr`. Row Level
  Security on every table. Verify users server-side with
  `supabase.auth.getUser()` — never trust a cookie alone.
- Zod (validation), date-fns (dates), Vitest (tests).
- PWA: manifest + icons, standalone display, no service worker, no offline.
- Scripts: `dev`, `build`, `lint`, `test`. All of `npm run lint`, `test` and
  `build` must pass at the end of every stage.
- Mobile first: design at 390 px width, tap targets ≥ 44 px, no hover-only
  actions, no horizontal scrolling.
- Pure logic (scheduler, parsing, validation) lives in plain modules under
  `src/lib/`, with unit tests in `tests/`, separate from React components.
- Dates/times are plain strings, never Date objects, in stored data.
- Work one stage at a time (see PROGRESS.md). Do not build later-stage
  features early. Update PROGRESS.md at the end of every stage.
- Database: `plans`/`timetables` are per-user jsonb documents validated with
  Zod in the app. `ai_usage` has no update/delete policy so users cannot reset
  their daily AI limit. "Delete my data" removes plans and timetables only.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
