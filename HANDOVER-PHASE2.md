# HANDOVER — PlanDulu / Assignment Divider: Phase 2 (next features)

**For:** the coding agent that picks this project up next.
**From:** the project owner, via the phase-1 agent.
**Written:** 2026-12-03, after phase 1 (Stages 1–6) was completed and deployed.

Read this whole document before writing any code. Together with `AGENTS.md`
(hard rules + stack) and `PROGRESS.md` (state, gotchas, checklists) it is
the source of truth. If something here is unclear or you think it is wrong,
stop and ask the owner. Do not guess and do not silently change the design.

---

## 0. How you must work

1. Work **one feature at a time** (section 6). At the end of each feature,
   stop, report, and wait for the owner's "next".
2. Do not build anything outside the current feature.
3. Update `PROGRESS.md` at the end of every feature (status, decisions,
   open questions, owner manual steps).
4. `npm run lint`, `npm run test` and `npm run build` must pass at the end
   of every feature. New pure logic gets unit tests in `tests/`.
5. Never put secrets in the repo, logs or chat. Never print an environment
   variable value. The brief text is never stored or logged.
6. Deployment: pushes to `master` auto-deploy (Cloudflare Workers Builds
   and Vercel both watch the repo). Don't be surprised that both exist —
   see section 1.

## 1. Current state

- **Repo:** https://github.com/miiidev/plandulu (branch `master`)
- **Live URLs (both share the same Supabase project and data):**
  - Vercel: `https://plandulu.vercel.app` (or similar — check the dashboard)
  - Cloudflare: `https://plandulu.ahmad-syahmi3211.workers.dev`
- **Supabase project:** one project; schema applied (tables, RLS,
  triggers, grants — all verified). The Supabase MCP in opencode is
  connected to it (see section 4.4 before using it).
- **Phase 1 is complete:** auth (Google), timetable, AI brief reading
  (OpenRouter), review, scheduling, plan screen (tick/move/re-plan,
  switcher), backup export/import, delete-my-data, security headers,
  120 passing tests.
- **What phase 1 did NOT build** (deliberately — these are now phase 2):
  see section 6.

## 2. Hard rules (unchanged from phase 1)

- The AI only **reads** briefs and returns JSON. It never writes any part
  of an assignment and never suggests topics/companies/arguments/content.
- The only AI provider is **OpenRouter** (server-side only).
- The pasted brief text is **never stored** (database, logs, analytics) and
  never logged. This applies to PDF uploads too (F5).
- No analytics, tracking or ads.
- No keys in browser code; only `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` reach the browser. **Never use the
  Supabase service role key anywhere.**
- English UI. Dates "Fri 18 Dec", times "2:00 pm", timezone
  Asia/Kuala_Lumpur (UTC+8). Stored dates are `YYYY-MM-DD`, times `HH:MM`,
  plain strings, local Malaysian time.
- English UI only, mobile-first at 390 px, tap targets ≥ 44 px, no
  hover-only actions, no horizontal scrolling.

## 3. Architecture map

```
src/app/(auth)/login/            login screen (client form in login-form.tsx)
src/app/auth/callback/           OAuth code exchange -> routes by timetable state
src/app/(app)/layout.tsx         protected layout (getUser) + nav
src/app/(app)/page.tsx           home placeholder (links)
src/app/(app)/timetable/         server page + client editor (week tabs, classes,
                                 copy-to-days, study window, max hours, skip)
src/app/(app)/start/             brief textarea + date + Make my plan / manual
src/app/(app)/review/            client editor (deliverables w/ confirm badges,
                                 steps w/ reorder, warnings/rubric collapsed,
                                 "Looks good, schedule it" saves + opens /plan)
src/app/(app)/plan/              client view (overload banner, Overdue/Today/
                                 Upcoming(14d)/Later, tick, Move, progress bars,
                                 needsDate, unscheduled, Re-plan, switcher)
src/app/(app)/settings/          export/import backup, delete my data, sign out
src/app/dev/scheduler/           dev-only scheduler lab (404 in production)
src/app/api/plan/route.ts        AI route (auth, Zod, limit, usage row, OpenRouter)
src/app/api/health/route.ts      protected liveness check
src/proxy.ts                     session refresh (Next 16's renamed middleware)

src/lib/dates.ts                 date/time formatting + day arithmetic (pure)
src/lib/timetableValidation.ts   timetable validation + copy + defaults (pure)
src/lib/planView.ts              plan-screen grouping/overload/progress (pure)
src/lib/schedule/types.ts        THE one place for data shapes: TimetableData,
                                 Session, PlanData, scheduler types (+ Zod)
src/lib/schedule/time.ts         minute arithmetic + 15-min grid (pure)
src/lib/schedule/freeTime.ts     free blocks per day (pure)
src/lib/schedule/allocate.ts     Phase 1: hours -> days, backward (pure)
src/lib/schedule/layout.ts       Phase 2: days -> sessions (pure)
src/lib/schedule/schedule.ts     orchestrator (pure; deterministic: `now` is input)
src/lib/schedule/move.ts         move one session (pure)
src/lib/ai/systemPrompt.ts       the exact system prompt (do not reword)
src/lib/ai/schema.ts             Zod for the AI JSON (lenient coercions)
src/lib/ai/parse.ts              tolerant JSON extraction (pure)
src/lib/ai/quotes.ts             rubric quote verification (pure)
src/lib/ai/providers.ts          OpenRouter call + retry ladder (pure, injected fetch)
src/lib/ai/plan.ts               primary->fallback orchestration (pure-ish)
src/lib/ai/toPlanData.ts         AI JSON -> PlanData (client-side, pure)
src/lib/storage/timetableRepo.ts load/upsert the timetable row
src/lib/storage/planRepo.ts      list/load/create/update/loadAll plans
src/lib/storage/backup.ts        export/import backup documents

supabase/schema.sql              the one-time DB schema (already applied)
wrangler.jsonc / open-next.config.ts / .dev.vars / public/_headers
                                 Cloudflare Workers deployment
tests/                           120 unit tests (dates, timetable, freeTime,
                                 schedule A–D, move, parse, aiSchema, quotes,
                                 plan (mocked fetch), toPlanData, planView, backup)
```

Conventions that matter:

- Pure logic lives in `src/lib/**` plain modules with unit tests; React
  components stay thin and never contain scheduling logic.
- The scheduler is deterministic: `today` and `now` are always passed in.
- Data is validated with Zod at the boundary (AI output, storage reads,
  backups); the stored `jsonb` documents are the PlanData/TimetableData
  shapes in `src/lib/schedule/types.ts`. Change a shape there once, and
  update the Zod schema in the same file.
- Screens are server shells + one client component each. Client components
  use the browser Supabase client (`src/lib/supabase/client.ts`); server
  code uses `src/lib/supabase/server.ts` and verifies with
  `supabase.auth.getUser()` — never trust a cookie alone.
- Mutations to a plan write the whole jsonb document in one update
  (atomic re-planning). Optimistic local state reverts on failure.

## 4. Gotchas learned in phase 1 (read before touching anything)

1. **Next.js 16:** middleware is `src/proxy.ts`, function name `proxy`.
   `useSearchParams()` needs a `<Suspense>` wrapper. Cache Components are
   disabled in `next.config.ts` on purpose (auth cookies vs prerendering).
2. **Zod 4:** lenient optional keys need `.nullish().transform(...)`; a
   union containing `z.undefined()` + `.transform()` marks the key required.
3. **React hooks lint:** no synchronous `setState` in effect bodies — do
   the work in a `Promise.resolve().then(...)` or an async callback.
4. **Supabase MCP** (in `~/.config/opencode/opencode.json`): the
   `project_ref` in the remote MCP URL must match the app's project.
   If `PGRST205 "not in the schema cache"` appears even though the table
   exists, run `NOTIFY pgrst, 'reload schema'` (execute_sql). Enabling the
   Google provider in the Supabase dashboard requires pasting credentials
   AND clicking Save — the toggle alone doesn't stick.
5. **Cloudflare deployment:** Workers Builds must use
   `npx opennextjs-cloudflare build` as the build command (deploy:
   `npx wrangler deploy`). `compatibility_date` in `wrangler.jsonc` must
   not be in the future. Non-secret runtime vars live in
   `wrangler.jsonc` `vars` (repo deploys would otherwise wipe dashboard
   vars); `OPENROUTER_API_KEY` stays a dashboard secret. On Vercel, all 8
   env vars live in the dashboard. `NEXT_PUBLIC_*` is build-time on BOTH
   platforms — retrigger a build after changing them.
   The worker is ~1.8 MiB gzip (free limit 3 MiB); `src/proxy.ts` runs on
   Cloudflare via experimental adapter support — watch it.
6. **`maxDuration = 60`** on `/api/plan` is Vercel-specific and simply
   ignored on Cloudflare (Workers limit CPU time, not wall-clock — a 55 s
   OpenRouter wait is fine).
7. Local dev is plain `npm run dev` + `.env.local`; `npm run preview`
   runs the real Workers runtime locally.

## 5. Definition of done for every feature

A deployed, working feature on the live site(s); unit tests for all new
pure logic; `lint` / `test` / `build` pass; `PROGRESS.md` updated; the
owner has tested it on a phone. Security checklist from phase 1
(`PROGRESS.md` "Security checklist") still applies — in particular RLS and
"brief never stored" for F5.

## 6. Phase-2 features (from the phase-1 handover section 15)

Build one at a time, in this suggested order (cheapest-value first; the
owner may re-order). Each spec below is the contract — implement it
exactly, and ask if it seems wrong.

### F1. One-off busy blocks UI
- The data already exists: `TimetableData.busy[]`
  (`{ id, date: YMD, start: HH:MM|null, end: HH:MM|null, note }` — null
  times mean all day). The scheduler already subtracts busy blocks
  (`freeTime.ts`) — no scheduler changes needed.
- UI in the timetable screen: a new "Days off & one-off blocks" section:
  - add a busy block: date, optional start/end (empty = all day), note
    (max 200 chars); edit and delete.
  - add/remove days off (`daysOff: YMD[]`) with a simple list.
- Validation: end after start; the block's date is a valid YMD. Reuse the
  patterns in `timetableValidation.ts` + extend its tests.
- Acceptance: a busy block visibly removes time from schedules
  (visible in `/dev/scheduler` and on the Plan screen after re-plan).

### F2. Calendar export (.ics)
- New pure module `src/lib/calendar/ics.ts` + tests.
- `planToIcs(plan, planId)` returns a valid VCALENDAR string: one VEVENT
  per not-done session (done sessions optionally included — decide and
  note it), `DTSTART`/`DTEND` with `TZID=Asia/Kuala_Lumpur` (also emit a
  VTIMEZONE or use UTC offsets +08:00 — simplest correct option wins),
  `SUMMARY` = step title, `DESCRIPTION` = deliverable name + plan title,
  `UID` = `<planId>-<sessionId>@plandulu`.
- ICS rules that must be unit tested: CRLF line endings, 75-octet line
  folding, escaping of commas/semicolons/newlines in text values.
- Button on the Plan screen: "Add to calendar (.ics)" — client-side blob
  download, like the backup export. No server route, no storage.

### F3. "What you're marked on" panel
- Pure module `src/lib/rubricView.ts` + tests: for each rubric criterion,
  sum `est_hours` of steps whose `linked_criterion` matches (exact match
  after trim; steps with no/unknown criterion go into an "Unlinked" group).
  Output: `{ criterion, weightPercent, plannedHours, shareOfHours }`.
- Panel on the Plan screen (collapsed by default): each criterion with
  weight % vs share of planned hours, and a gentle flag when a criterion
  has ≥ 20% weight but < 10% of planned hours (or zero linked hours).
- The point: help the student notice effort misallocated against marks.
  No AI, no new data — pure derivation from the stored plan.

### F4. PDF brief upload (text PDFs only)
- On the Start screen: "or upload a PDF" next to the textarea.
- **The PDF never reaches a server.** Extract text client-side with
  `pdfjs-dist` (bundled for the browser). Show the extracted text in the
  existing textarea so the user can check/fix it; the existing 200–12,000
  validation applies.
- If the PDF has no extractable text (scanned/images), show a friendly
  error: "This PDF looks scanned — copy the text in manually."
- Hard rule: no upload to storage, no server route, nothing logged.
- Acceptance: a text PDF becomes editable brief text; a scanned PDF is
  refused gracefully; the brief still never persists anywhere.

### F5. Second brief in the same plan
- Owner decision needed before building: the cleanest model is a
  **Review-level merge**: while on Review, "Add another brief" runs the
  AI read again and merges the NEW deliverables/steps into the current
  draft (new ids; steps appended; warnings/rubric concatenated;
  `source: "ai"`), then the user dedupes manually and schedules once.
- Never auto-merge by name. Let the user delete duplicates on Review.
- The plans table stays one document per plan (no schema change).

### F6. Anonymous try-first sign-in
- Supabase anonymous sign-in (`signInAnonymously`) on the login screen:
  "Try without an account". Anonymous users get full app function under
  their own auth.uid (RLS already isolates them; the daily AI limit
  applies per anonymous user too — note in PROGRESS that this can be
  abused for limit resets; acceptable for a free app, flag it to the
  owner).
- "Link your Google account" in Settings: `linkIdentity({ provider:
  "google" })` — data survives because the user id is preserved.
- Copy: make clear the trial data lives in the browser session's account
  and linking keeps it.

### F7. Mandatory breaks + preferred time of day
- Extend `PlanData.settings` and `TimetableData`: add optional fields with
  defaults so OLD stored plans keep validating (backward compatible Zod —
  use `.default()` so missing = old behaviour):
  - `settings.breakMinutes` (default 0 = off; allowed 10/15/30)
  - `settings.preferredTime: "morning" | "evening" | null` (default null)
- Scheduler changes (in `layout.ts` + `freeTime.ts`, all with new tests):
  - breaks: after each session, advance the block cursor by
    `breakMinutes` before the next session on the same day (breaks never
    cross free blocks); capacity math stays as-is.
  - preferred time: order the day's free blocks morning-first (before the
    study-window midpoint) or evening-first when choosing where to place
    sessions. Allocation (Phase 1) is unchanged.
- Update the dev lab presets to demo both settings.

### F8. Drag-to-draw timetable grid
- An alternative editor skin for the timetable screen: a week grid
  (Mon–Sun columns, time rows 08:00–22:00, 30-min snap) where dragging
  creates a class; dragging edges resizes; tap opens the name form.
- The underlying `TimetableData` and ALL validation stay exactly as-is —
  the grid is an input method, not a new data model. Overlaps are
  rejected with the same messages.
- Keep the existing list editor as a fallback (toggle "Grid / List"), for
  accessibility and small screens.

### F9. Reminders (needs a design decision — do not build without one)
- Real reminders need a scheduler + push, i.e. a service worker (banned
  in phase 1) and either Cloudflare Cron Triggers or Vercel Cron hitting
  a protected route, plus Web Push subscriptions in a new table
  (`push_subscriptions` with RLS). That is a meaningful new surface.
- Cheaper alternative: session-start reminders — when the PWA is opened
  near a session's start time, show an in-app banner (no service worker).
- Ask the owner which scope they want before implementing anything.

## 7. Order and cut lines

- Suggested order: **F1 → F2 → F3 → F4 → F6 → F7 → F5 → F8 → F9**.
- F1–F4 are small and independent; ship each on its own.
- Stop and ask the owner before F5 (merge design) and F9 (scope decision).
- If a feature turns out to conflict with a phase-1 rule (e.g. push
  notifications vs "no service worker"), stop and ask — do not decide.

## 8. What to report at the end of every feature

1. Files created or changed. 2. What passes (lint/test/build). 3. Exactly
how the owner tests it (incl. any dashboard steps). 4. Anything assumed or
unsure about. 5. The updated `PROGRESS.md`.
