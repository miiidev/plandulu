# PROGRESS.md — Assignment Divider / PlanDulu

Updated at the end of every stage. Stages are defined in the handover
document (section 14); work one stage at a time and stop for the owner's
"next" between stages.

**Phase 1 (Stages 1–6) is complete. Phase 2 (next features) is specified
in `HANDOVER-PHASE2.md`** — features F1–F9, working rules, architecture
map, and gotchas.

## Phase 2 status

- [x] **F4: PDF brief upload** — DONE (code), accepted by owner, deployed.
- [x] **F1: One-off busy blocks UI** — DONE (code), accepted by owner,
      deployed.
- [x] **F2: Calendar export (.ics)** — DONE (code), accepted by owner,
      deployed.
- [x] **F3: "What you're marked on" panel** — DONE (code), accepted by
      owner, deployed.
- [x] **F6: Anonymous try-first sign-in** — DONE (code), awaiting owner
      acceptance. **Owner manual step: enable anonymous sign-ins**
      (Supabase → Authentication → Sign In / Providers → Anonymous →
      Enable, then Save).
- [x] **F7: Mandatory breaks + preferred time of day** — DONE (code),
      awaiting owner acceptance. **Decision (owner, 2026-12-03): the two
      settings live on `TimetableData`** (not PlanData.settings as the
      handover's wording suggested) — they are study-habit settings, the
      timetable editor's "Study hours" section is their UI, and re-plans
      pick them up automatically.
- [x] **F5: Second brief in the same plan** — DONE (code), awaiting owner
      acceptance. Review-level merge as approved.
- [x] **G: Plan management gaps** — DONE (code), awaiting owner acceptance.
      Three real holes found in a post-phase-2 review, all fixed:
      1. **Delete a single plan** (only "Delete my data" existed; the
         20-plan cap made this urgent) — Delete button with inline confirm
         on /plan; deleting the last plan shows a friendly empty state
         with a "Make my plan" CTA.
      2. **Rename a saved plan** — inline rename on /plan.
      3. **Unconfirmed (needsDate) deliverables in SAVED plans were stuck**
         — /review only ever loaded the *pending* plan, so the Plan
         screen's "confirm dates on the review screen" instruction led
         nowhere. Fixed: `/review?id=<planId>` loads a saved plan into the
         editor; saving runs "Save & re-schedule" which updates the SAME
         row (title + document, no schema change) and re-schedules with
         done sessions kept. The Plan screen's management row (Edit /
         Rename / Delete) and the needsDate panel now link there.
- [x] **F8: Drag-to-draw timetable grid** — DONE (code), awaiting owner
      acceptance.
- [x] **F9: Reminders (real push)** — DONE (code), awaiting owner
      acceptance. **Owner decision (2026-12-03): scope 1 — real push**;
      the phase-1 "no service worker" rule is lifted FOR THIS FEATURE
      ONLY (no caching, no offline). See the owner manual steps below.
- [ ] **F5: Second brief in the same plan** — OWNER APPROVED the
      Review-level merge design (2026-12-03): "Add another brief" on Review
      re-runs the AI read and merges NEW deliverables/steps into the
      current draft (new ids, steps appended, warnings/rubric
      concatenated, `source: "ai"`); user dedupes manually; never
      auto-merge by name; one document per plan. Not built yet.
- [ ] F6, F7, F5, F8, F9 — not started. F9 needs a scope decision
      (in-app banner vs real push) before any work.

## Decisions made (Plan management, G)

- `planRepo` gained `updatePlanRow` (title and/or document in one update)
  and `deletePlan` (RLS scopes the delete to the owner; timetable and
  other plans untouched). No schema change; pure storage glue → no new
  unit tests (existing suites unchanged).
- Review editor loads by priority: `?id=` saved plan → sessionStorage
  pending plan → blank manual. In edit mode the save button becomes
  "Save & re-schedule": one `updatePlanRow` writes title + document to
  the SAME row, the scheduler keeps done sessions (existing re-plan
  behaviour), and the user lands back on /plan?id=<same id>. The pending
  sessionStorage plan is untouched in edit mode.
- Plan screen: header gained Edit plan / Rename / Delete (inline confirm
  with "your timetable and other plans are kept" copy). The load effect
  was extracted into a `load` callback so delete can reload without a
  navigation; deleting the last plan sets an explicit empty state
  ("No plans yet" + CTA) instead of the old forever-"Loading…" render.
- The needsDate panel now says "Open the plan editor to set and confirm
  their dates, then re-schedule" with an Edit plan button.
- Note: re-scheduling after an edit re-places not-done sessions from the
  current time — the same semantics as "Re-plan from now", by design.

## Decisions made (navigation performance, 2026-12-03)

- Symptom: page-to-page navigation felt delayed. Causes found: (1) no
  `loading.tsx` anywhere — taps looked frozen until the whole server
  render (auth + data loads) finished; (2) Next skips prefetching dynamic
  pages without a loading boundary, so every click started from zero;
  (3) TWO serial Auth-server round trips per navigation — proxy.ts
  `getUser()` + layout `getUser()`; (4) the Plan screen fetched plans,
  then the plan, then the timetable strictly serially.
- Fixes, security unchanged: `src/app/(app)/loading.tsx` (instant
  skeleton + enables Next's partial prefetch of the app shell);
  proxy.ts switched to `auth.getClaims()` — verifies the JWT signature
  locally against cached JWKS instead of a network call per navigation,
  still triggers cookie refresh when expired (Supabase SSR's documented
  middleware optimization; layout keeps `getUser()` as the security
  boundary); plan-view sets "now" immediately and loads the timetable in
  parallel with the plan chain.
- Not done (deliberately): caching pages/cookies (auth-correctness first;
  every page must render fresh per the phase-1 rule), full prefetch of
  dynamic pages (would double server work), router staleTimes config.

## Decisions made (Phase 2, F9)

- **Scope decision (owner, 2026-12-03): real push reminders.** The
  phase-1 "no service worker" ban is lifted for this feature only:
  `public/sw.js` exists ONLY to display push notifications and open the
  plan on click — no caching, no offline, the PWA rules otherwise
  unchanged.
- **No service-role key anywhere.** The only cross-user surface is two
  SECURITY DEFINER functions in `supabase/schema-push.sql`
  (`due_soon_sessions`, `remove_push_subscription`), both comparing the
  caller's secret against `app.cron_secret` (set by the owner via
  ALTER DATABASE, value = the CRON_SECRET env secret). With the wrong
  secret they return nothing/error.
- **Sender runs on Cloudflare.** The adapter has no `scheduled` support,
  so `worker-cron.js` (wrangler `main`) wraps the OpenNext fetch handler
  and adds a scheduled handler that calls `/api/push/cron` through the
  SAME handler (no network hop). `wrangler.jsonc` gains
  `triggers.crons: ["*/15 * * * *"]`. Verified with
  `wrangler deploy --dry-run`: **2024 KiB gzip** (limit 3000).
- **Crypto from scratch** (no `web-push` npm — it needs Node crypto):
  `src/lib/push/vapid.ts` (RFC 8292 ES256 JWT via WebCrypto) and
  `src/lib/push/encryption.ts` (RFC 8291 aes128gcm). Verified by a
  CLIENT-side decrypt round-trip in `tests/pushCrypto.test.ts` — the
  test decrypts with the browser's keys, proving real interop shape.
- **One push per session start:** the cron fires at :00/:15/:30/:45 and
  pushes sessions whose start is in `[now, now+15)` Malaysian time — a
  session starting at HH:MM is reminded exactly at HH:MM. Missed windows
  (downtime) do NOT catch up; done sessions never push; the window logic
  (`isDueSoon`) and payload building (`buildPushes`) are pure and tested.
- Dead subscriptions (404/410) are removed via the guarded RPC. Payload:
  title "Time to study: <step>", body "<plan> · 2:00 pm–4:00 pm today",
  url /plan?id=…, tag "<planId>-<sessionId>". Nothing is logged.
- **VAPID public key reaches the browser** via the authenticated
  /api/push/key route — it is a public identifier by spec, not a secret;
  the private key, VAPID_SUBJECT and CRON_SECRET are server-only secrets
  on both platforms. `.env.example` documents the four names.
- Settings gained "Session reminders" (state: unknown/on/off/denied/
  unsupported; iOS requires home-screen install). Subscribe/unsubscribe
  flows go through authenticated `/api/push/key` + `/api/push/subscribe`
  (POST upsert, DELETE) — `push_subscriptions` RLS scopes every row to
  its owner; the cron route uses no session, only the cron secret.
- Tests: +19 (window logic, payload building/dedupe, VAPID JWT
  verification, RFC 8291 client-side decrypt round-trip). 219 total.

## Decisions made (Phase 2, F8)

- New component `src/app/(app)/timetable/timetable-grid.tsx` + pure
  geometry module `src/lib/timetableGrid.ts` (+ `tests/timetableGrid.test.ts`):
  week grid Mon–Sun, rows 08:00–22:00 in 30-minute slots (28 rows, 16 px
  each, ≈450 px tall — fits a phone screen vertically, no horizontal
  scrolling at 390 px).
- The grid is an INPUT METHOD only: it edits the same
  `TimetableData.classes` array through the same `update({ classes })`
  path (which flips `skipped`), and all validation is the existing
  `classIssues` — overlaps are rejected with the exact same messages as
  the list editor. The stored shape did not change at all.
- Gestures: drag on empty space creates a class (opens the name form,
  30-minute snap via `dragRange`); dragging a block's top/bottom edge
  resizes it live (invalid result snaps back and shows the same overlap
  message); tapping a block opens the name form (Update/Delete/Cancel).
  Pointer events with pointer capture; `touch-action: none` so mobile
  drags work; a just-resized flag stops the release click from opening
  the form.
- Geometry helpers are pure and unit tested: `slotToHhmm` (row → slot
  start), `hhmmToSlot` (snaps down), `classRows` (span; a 22:00 end maps
  one row past the last slot — a bug my own test caught twice before the
  code was right), `dragRange` (direction/rounding/clamping).
- Grid / List toggle at the top of the timetable screen
  (`aria-pressed`); the LIST editor stays the DEFAULT and the accessible
  fallback per the spec (grid is pointer-only input). Both skins edit the
  same local state; Save/Study hours/days-off sections are shared.
- Known tradeoffs, noted for the owner: class-name text is truncated at
  390 px (7 narrow columns — tap the block to see/edit the full name);
  30-minute blocks are 16 px tall, so fine-grained edits are easier in
  the list editor; the grid needs JavaScript/pointer support, which is
  exactly why the list editor remains.

## Decisions made (Phase 2, F5)

- Review-level merge exactly as the owner approved: on Review, "+ Add
  another brief" opens a textarea; "Read and add it" POSTs to the existing
  `/api/plan` route (same auth, Zod validation, daily limit — a second read
  counts against the limit) and merges client-side.
- Pure module `src/lib/ai/merge.ts` + tests (`tests/mergePlan.test.ts`):
  deliverables/rubric/warnings APPENDED with no name matching and no
  dedupe; steps appended and renumbered `order` 1..n; incoming steps keep
  their references to the incoming deliverables; `source` becomes "ai";
  `settings` and the current `model` are kept (model falls back to the
  incoming read's when the current plan had none); format requirements
  take the first stated value per field and concatenate the free-text
  `other` lines with " — ". `mergeSummary` counts what was added for the
  confirmation note.
- The plan stays ONE document per plan row (no schema change). Manual
  dedupe uses the existing Delete buttons on Review deliverables/steps.
- Title is NOT auto-changed when merging — the user edits it on Review
  (it already covers the combined work).
- Error handling mirrors Start: friendly limit/invalid/ai_failed/network
  messages, 401 → /login. The second brief is never stored or logged.
- UI note after a successful merge: "Check for duplicates and delete what
  you don't need — nothing was merged by name."

## Decisions made (Phase 2, F7)

- Storage decision recorded above (owner chose TimetableData). Schema:
  `breakMinutes: 0|10|15|30` with `.default(0)` and
  `preferredTime: "morning"|"evening"|null` with `.default(null)` —
  `.default()` keeps every OLD stored timetable row and old backup valid
  (missing = old behaviour). TypeScript's `TimetableData` now requires the
  fields, and the literal sites (helpers, defaults, dev presets) were
  updated; `Partial<TimetableData>` rejects invalid values at compile time.
- Breaks (`layout.ts`): after each placed session the block cursor advances
  by `breakMinutes` before the next session in that block. A break never
  crosses a free block — when it does not fit, the block is exhausted and
  the next block starts fresh (its start still snaps up to the 15-minute
  grid). Capacity/allocation math (Phase 1) unchanged per spec, so breaks
  can turn into leftover/unscheduled hours; that shows up as
  `unscheduled_hours` on the Plan screen.
- Preferred time (`freeTime.ts`): `freeBlocksForDay` returns chronological
  blocks (morning-first — the existing default) or, for "evening",
  reversed so later blocks fill first. `layoutDay` consumes them in order,
  so placement follows the preference; ordering lives in freeTime, not
  layout, so both layers stay testable.
- `effectiveTimetable` now carries `breakMinutes` and `preferredTime`
  (with fallbacks for null/skipped timetables); `schedule()` passes
  `et.breakMinutes` into `layoutDay`. `move.ts` is unchanged (a moved
  session snaps to the next free slot; breaks are a full-layout concern).
- UI: "Study hours" section gained a break select (No breaks / 10 / 15 /
  30) and a three-button preferred-time segmented control (No preference /
  Mornings / Evenings, `aria-pressed`, ≥44 px targets).
- Dev lab: all six presets carry the new fields explicitly, and a new
  preset "G: breaks + evenings" demos 15-minute breaks + evening-first
  placement.
- Tests (+13 in `tests/f7Settings.test.ts`): old-row defaults, invalid
  break values rejected, each allowed value accepted; layout break
  behaviour (advance, cross-edge drop, cross-piece gaps, leftover growth,
  0 = back-to-back); free-time ordering (default/evening/morning) and
  effectiveTimetable carry-through. Two test drafts were wrong before the
  code was — grid snapping (620 → 10:30) and a missing per-block `stepId`
  on sessions; the implementation was correct.

## Decisions made (Phase 2, F6)

- Login screen gained "Try without an account" (`signInAnonymously()`),
  below "Continue with Google". On success the routing mirrors the OAuth
  callback exactly (no timetable row → /timetable; has one → /), so a
  returning trial user lands in the right place. Loading state is now per
  button (`loadingKind`), both disabled while either flow runs.
- Copy states the important part: the trial has its own account, and
  linking Google later KEEPS everything (same auth.uid → same RLS-scoped
  rows).
- Settings gained a "You're on a trial" section (teal, only rendered when
  `user.is_anonymous`): "Link your Google account" runs
  `linkIdentity({ provider: "google" })` with redirectTo `/auth/callback`,
  so the existing callback handles the return (code exchange → route by
  timetable state). The user id never changes, so plans/timetable/ai_usage
  all survive the link.
- Known limitation, flagged to the owner as the handover requires: the
  daily AI limit counts per auth.uid, and an anonymous user can hit the
  limit, sign out, start a NEW anonymous session, and get a fresh limit.
  Acceptable for a free app; revisit if abuse shows up in ai_usage
  counts. (Sign-in-anonymous rate limiting can be enabled in Supabase if
  it ever becomes a problem.)
- No new pure logic → no new tests; existing suites untouched.
- OWNER MANUAL STEP: Supabase → Authentication → Sign In / Providers →
  Anonymous → Enable + Save (the toggle-alone gotcha from phase 1 applies
  — click Save). Without it the trial button returns an error.
- Security note: anonymous users are real auth users — RLS isolates their
  data exactly like Google users'; nothing else changed.

## Decisions made (Phase 2, F3)

- Pure module `src/lib/rubricView.ts` + tests in `tests/rubricView.test.ts`:
  `rubricRows(plan)` returns one row per rubric criterion (rubric order)
  as `{ criterion, weightPercent, plannedHours, shareOfHours }` plus one
  extra boolean field `flagged` (documented extension of the handover's
  output shape — the flag rule is business logic and belongs in the pure
  module, not the component).
- Matching: steps' `linked_criterion` matches a rubric criterion exactly
  after trimming; blank rubric criteria are skipped; steps with a
  null/blank/unknown criterion accumulate into a trailing "Unlinked" row
  (omitted when zero hours). `shareOfHours` = criterion hours / ALL
  planned step hours × 100 (0 when nothing is planned).
- Flag rule: `weightPercent >= 20 && shareOfHours < 10` (zero linked
  hours is the share = 0 case) — exactly the handover's "gentle flag".
  Boundary tests pin 20% weight / 10% share.
- Panel: collapsed `<details>` on the Plan screen between the per-
  deliverable progress bars and Overdue, shown only when the plan has a
  rubric. Rows show "N% of marks · X h planned (Y% of hours)"; flagged
  rows get an amber sentence suggesting more time. A footer note appears
  when any steps are unlinked.
- No AI, no new data, no schema or scheduler changes.

## Decisions made (Phase 2, F2)

- Pure module `src/lib/calendar/ics.ts` + tests in `tests/ics.test.ts`:
  `planToIcs(plan, planId, { stamp?, planTitle? })`, `escapeIcsText`,
  `foldLine`, `icsDateTime`, `icsStamp`, `icsFilename`, and the browser
  helper `downloadPlanIcs` (blob download, same pattern as the backup
  export; no server route, nothing stored or logged).
- Signature note: the handover's contract is `planToIcs(plan, planId)`;
  an options object carries `stamp` (DTSTAMP is required by RFC 5545 and
  the module must stay pure — the repo convention is that "now" is always
  an input) and `planTitle` (the title lives in the plans table row, not
  in the PlanData document).
- Timezone: inline VTIMEZONE (`TZID:Asia/Kuala_Lumpur`, fixed
  TZOFFSETFROM/TO +0800 — Malaysia has no DST) and
  `DTSTART;TZID=Asia/Kuala_Lumpur:` / `DTEND;...` on every event. Chosen
  over bare UTC offsets for maximum compatibility (Google/Apple/Outlook
  all honor a VTIMEZONE).
- Done sessions are EXCLUDED from the export (decided and noted per the
  spec's open point): the calendar should show the work still ahead.
- DESCRIPTION = "deliverable name — plan title" (plan title only when the
  step has no deliverable). UID = `<planId>-<sessionId>@plandulu`.
- ICS correctness is unit tested: CRLF endings + final CRLF, 75-octet
  folding where continuation lines count their leading space (fold limit
  74 after the first line — caught by a test), UTF-8 multi-byte folding
  (emoji never split on surrogate boundaries), escaping of
  `\` `;` `,` and newlines.
- Button "Add to calendar (.ics)" on the Plan screen under "Re-plan from
  now" (secondary style, h-12). File name: `plandulu-<slug of title>.ics`.
- No AI, no new data, no scheduler changes.

## Decisions made (Phase 2, F1)

- Pure logic added to `timetableValidation.ts`: `busyIssues` (date valid
  YMD, both times empty = all day, or both times set with end after start;
  note ≤ 200 — an empty-string time from the form means "not filled in"),
  `addDayOff` (dedupe + sort), `dayOffIssues` (valid + not already a day
  off), `sortBusy` (by date, then start, all-day first; non-mutating).
  `validateTimetable` now also validates `busy[]` and `daysOff[]`, so bad
  data can never be saved.
- No scheduler changes: `freeTime.ts` already subtracted busy blocks and
  days off (verified by the phase-1 tests). Overlapping busy blocks are
  allowed (they only reduce free time further); the spec's validation list
  is exactly date-validity and end-after-start.
- UI: new "Days off & one-off blocks" section in the timetable editor,
  after Study hours — days-off date + Add + Remove list; one-off block
  add/edit/delete form (date, optional start/end, note ≤ 200) matching the
  class editor's patterns (Edit loads the form, Delete filters, crypto
  UUIDs). Edits stay local until "Save timetable", which runs the extended
  validation; RLS + per-user storage unchanged.
- Display: blocks show `formatYMD(date)` ("Fri 18 Dec") and either
  "2:00 pm – 5:00 pm" or "All day". Noteless blocks display as "Busy".

## Decisions made (Phase 2, F4)

- `pdfjs-dist` 6.5.438 extracts text **entirely in the browser**: the File
  is read client-side and the text lands in the existing textarea (with
  the existing 200–12,000 validation). The PDF is never uploaded, stored
  or logged — no server route, no storage, matching the hard rule.
- The pdf.js worker ships as the static asset `public/pdf.worker.min.mjs`
  (1270 KiB) and `workerSrc` points at `/pdf.worker.min.mjs`. This avoids
  any bundler-specific worker wiring (Turbopack/webpack/OpenNext) and
  works identically in dev, `next build` and Workers static assets.
- `scripts/copy-pdf-worker.mjs` runs on **postinstall** and refreshes
  `public/pdf.worker.min.mjs` from `node_modules/pdfjs-dist` so the
  committed copy can never drift from the installed version (pdf.js
  throws on API/worker version mismatch after upgrades). It skips the
  write when the bytes already match.
- `pdfjs-dist` is **dynamically imported** inside `extractPdfText`, so it
  is in no initial bundle and is never evaluated on the server. Worker
  bundle impact verified: 1840 → **2001 KiB gzip** (limit 3 MiB).
- New pure module `src/lib/pdf/text.ts` (`itemsToText`, `visibleLength`,
  `looksScanned`, `SCANNED_THRESHOLD = 40`) with tests in
  `tests/pdfText.test.ts`. The browser-only wrapper is
  `src/lib/pdf/extract.ts` (`extractPdfText`, `PdfExtractError` with
  kinds `too_large` (10 MB cap) / `invalid` / `scanned`,
  `pdfErrorMessage`).
- Runs are concatenated directly (briefs written in Word/Google Docs carry
  their spaces inside text runs) with line breaks at pdf.js `hasEOL`;
  trailing whitespace is trimmed per line, blank lines kept. Extraction
  quality is good-but-not-perfect by design — the user checks/fixes the
  text in the textarea before "Make my plan".
- Scanned/image-only PDFs (extraction under 40 visible chars) are refused
  with "This PDF looks scanned — copy the text in manually." Corrupt /
  password-protected / non-PDF files get the generic "could not be read
  as a PDF" message. Files over 10 MB are refused to protect phone memory.
- Extracted text longer than 12,000 chars is cut at 12,000 with an amber
  note telling the user to check it. The textarea still enforces its own
  maxLength.
- `public/pdf.worker.min.mjs` is minified, so it is ignored by ESLint
  (`eslint.config.mjs` globalIgnores).
- pdfjs-dist v6 note: `destroy()` is on the loading task
  (`getDocument(...)` result), not the document proxy, and `TextItem` is
  not exported from the package root — use a structural `"str" in item`
  check.
- Node-only caveat (does not affect the app): the modern `pdf.mjs` build
  crashes under Node; the browser build is what ships. Smoke-tested
  extraction against a hand-built text PDF via the legacy build —
  correct lines, correct scanned-length math.

## Stage checklist

- [x] **Stage 1: Foundation** — DONE, accepted by owner.
- [x] **Stage 2: Scheduler** — DONE, accepted by owner.
- [x] **Stage 3: Timetable** — DONE, accepted by owner.
- [ ] **Stage 4: AI + Start + Review** — DONE (code), awaiting owner
  acceptance.
- [ ] **Stage 5: Plan** — DONE (code), awaiting owner acceptance.
- [ ] **Stage 6: Backup, polish, security** — DONE (code), waiting for owner
  acceptance. Settings screen (edit timetable link, Export/Import backup
  with summary + confirm, Delete my data with confirm and "usage counters
  are kept" copy, Sign out, last-backup note with 7-day nudge), backup
  module + tests, security headers, nav/header polish for 390 px, security
  greps clean.

## Decisions made (Stage 2)

- Shared data shapes (TimetableData, Session + scheduler slices of PlanData)
  are defined once in `src/lib/schedule/types.ts` (TypeScript + Zod), as the
  handover requires; every other module imports from there.
- `now` is passed in as an HH:MM string on `today`; nothing in the scheduler
  reads the clock, so tests are deterministic.
- Kept sessions (done sessions of unfinished steps, all sessions of finished
  or needsDate steps) are treated as "reserved": they reduce a day's free
  time AND their hours count toward that day's maxHoursPerDay, so re-plans
  never exceed the daily cap. (The spec fixes capacity as
  min(maxHoursPerDay, usableHours); this keeps that formula honest when
  work is already done on a day.)
- A step whose deliverable_id points at a non-existent deliverable is
  treated like a null deliverable (nearest confirmed due date).
- Steps with NO confirmed deliverable at all keep their unscheduled_hours =
  remaining hours and produce no overload entry (overload is per
  deliverable).
- Session ids are "{stepId}-{n}"; numbering continues after kept sessions so
  re-plans never collide.
- Layout snaps free-block starts up / ends down to the 15-minute grid; piece
  hour totals are snapped to the nearest quarter hour. Sub-30-minute
  remainders become unscheduled leftover (pieces under 30 minutes cannot
  form a session at all).
- Move: the moved session keeps its id and duration, and lands on the
  15-minute grid. Move subtracts all OTHER sessions from free time and
  checks the day's capacity (min(maxHours, usable) ≥ other sessions' hours
  + this session).
- /dev/scheduler returns 404 in production (NODE_ENV gate) and is excluded
  from the nav; presets cover the handover's examples A–D plus a skipped
  timetable and a re-plan scenario.
- Bug found by tests and fixed: layout placed only one session per free
  block; now a piece keeps filling the same block (sessions ≤ 2h each)
  before moving to the next block.

## Decisions made (Stage 3)

- Post-login routing (handover section 5): the OAuth callback exchanges the
  code, then loads the timetable row — no row yet (first-time user) →
  /timetable; has a row → "/" for now (the /start target arrives in
  Stage 4). A DB error during this check defaults to /timetable.
- Timetable screen: server component loads the row (via timetableRepo with
  the server Supabase client) and passes it to a client editor; saves go
  through the browser client. The repo works with either client.
- "Skip for now" saves a clean skipped timetable (defaults, no classes).
  Adding or editing any class flips `skipped` back to false before saving.
  A skipped timetable shows a banner explaining the default hours.
- "Copy to other days" REPLACES the selected target days' classes with
  copies (fresh ids) of the active day's classes.
- All edits are local until "Save timetable"; save validates the whole
  timetable (window, max hours, per-class times, per-day overlaps) and only
  then upserts.
- A stored timetable row that fails Zod validation is treated as "no
  timetable" (screen starts from defaults) rather than crashing.
- daysOff / busy remain data-only fields for later stages — no UI for them
  in Stage 3, per the handover's screen list (one-off busy blocks UI is a
  "later stage" feature).

## Decisions made (Stage 4)

- The route inserts the ai_usage row AFTER the limit check and BEFORE the
  provider call (model = primary), so a request that reaches the provider
  always counts even if the AI then fails. A missing OPENROUTER_API_KEY
  returns the ai_failed/manual fallback WITHOUT inserting a row (the
  request never reaches a provider).
- Errors are opaque codes only ("limit", "ai_failed", "invalid", plus one
  friendly message for validation); HTTP statuses 401/400/429/502. The
  brief and model output are never logged or returned.
- Zod 4 note: lenient optional fields use `.nullish().transform(...)` —
  `z.union([..., z.undefined()]).transform()` marks keys required.
  Numeric-string coercion for order/est_hours/weight_percent, numeric
  word_count → string, missing nullable fields → null, missing booleans →
  false, missing arrays → empty. Dates/times stay strict.
- Review's "Looks good, schedule it" runs the scheduler client-side and
  shows a PREVIEW (sessions, overload, needsDate). Saving the plans row and
  the Plan screen are Stage 5 — the button will be rewired then.
- The pending plan travels Start → Review via sessionStorage ("pending-
  plan": { title, data }); Review falls back to a blank manual plan when
  nothing is stored (that IS manual mode). The stored plan is re-read on
  refresh; it will be cleared when the plan is saved (Stage 5).
- Deliverable editing: changing a date/time the student set marks it
  date_confirmed; the amber "Assumed or missing, please confirm" badge
  shows while (due_date_assumed || no date) && !date_confirmed, with a
  Confirm button. Unconfirmed deliverables are not scheduled (needsDate).
- scheduleIt() falls back to the default timetable rules when the timetable
  row can't be loaded, and uses Malaysian "now".
- ScheduleStep gained linked_criterion and uncertain so it matches PlanData
  steps (the scheduler ignores them).

## Decisions made (Stage 5)

- Overload and needsDate are DERIVED on the Plan screen from stored data
  (unscheduled_hours per deliverable; deliverables without a confirmed
  date), so no extra fields were added to PlanData beyond the handover's
  shape.
- Review's "Looks good, schedule it" now runs the scheduler, saves a new
  plans row (with sessions), clears the sessionStorage pending plan, and
  opens /plan?id=<new id>.
- Plan URL: /plan shows the most recently updated plan; /plan?id=… selects
  one; the switcher is a select that navigates by id.
- Mutations (tick, move, re-plan) update the whole jsonb document in one
  update (atomic re-planning). Local optimistic state reverts on save
  failure with a friendly message.
- "Now" is captured once on load and refreshed after each action, so lists
  don't shift mid-render.
- Done sessions in the past are history: they don't appear in any list
  (they're reflected in the progress bars). Not-done past sessions are the
  Overdue list.
- Progress: a step with all sessions done counts its full est_hours (the
  handover's "finished step" rule), otherwise the sum of done-session
  hours.
- The 20-plan limit surfaces as a friendly message on save (deleting plans
  arrives with Settings in Stage 6).

## Decisions made (Stage 6)

- Backup format exactly as specced: assignment-divider-backup-YYYY-MM-DD
  (Malaysian date).json, { version: 1, exportedAt, timetable, plans }.
  Export records "last backup" in localStorage (lost is fine).
- Import: Zod-validated, shows a summary, confirms before REPLACING data
  (delete all plans -> insert imported, upsert or delete the timetable).
  Pre-checks: at most 20 plans and no duplicate plan ids. A mid-import
  failure leaves a partially-replaced state with an honest message (the
  client cannot do this atomically without a server function; acceptable
  at this scale — re-import or use the exported backup to recover).
- "Delete my data" deletes plans + timetables only; ai_usage is untouched
  (no delete policy exists), and the copy says "Usage counters are kept."
- Security headers: nosniff, Referrer-Policy, X-Frame-Options DENY,
  Permissions-Policy, HSTS. A strict CSP is intentionally NOT set (Next.js
  nonce plumbing is easy to break; noted as a possible enhancement).
- Nav gained Settings; header wraps at 390 px.

## Security checklist (handover section 10) — verified status

- [x] Service role key appears nowhere in the code (git grep clean; only
      documentation mentions telling you never to use it).
- [x] `.env.local` is git-ignored (`git check-ignore .env.local` passes);
      `.env.example` contains names/defaults only.
- [x] No secrets in git history (grep of tracked files clean).
- [x] The brief is never logged, stored or returned in errors: /api/plan
      and lib/ai return opaque codes; no console logging of brief/model
      output anywhere (grep for console.log in src/ is empty).
- [x] AI route rejects unauthenticated requests (401 via getUser) and
      enforces the daily limit (ai_usage count, insert before the call).
- [x] The limit cannot be reset by users: ai_usage has no update/delete
      policy and no client code deletes from it.
- [x] Row Level Security: every table has owner-scoped policies; anon has
      no privileges. **Owner to verify with two Google accounts** (see
      below).
- [x] Security headers set in next.config.ts; no inline secrets.
- [ ] OWNER: two-account test — sign in as account A, create a plan and
      timetable; sign in as account B (e.g. coursemate) and confirm B sees
      only their own (empty) data, and cannot open A's plan by URL
      (/plan?id=<A's plan id> shows B's plans instead — the plan is not
      loaded for another user).

## Decisions made (Cloudflare migration, 2026-12-03)

- The owner chose Cloudflare Workers over the handover's Vercel plan (free
  forever, no spin-down, good KL latency). The code is plain Next.js —
  nothing host-specific had to change.
- Setup follows the official @opennextjs/cloudflare guide: wrangler.jsonc
  (nodejs_compat + global_fetch_strictly_public, ASSETS binding),
  open-next.config.ts (no R2 cache — the app is fully dynamic),
  .dev.vars (git-ignored), public/_headers for static caching, preview/
  deploy/upload/cf-typegen scripts, initOpenNextCloudflareForDev() in
  next.config.ts.
- VERIFIED locally on Windows: the OpenNext build works, `wrangler deploy
  --dry-run` reports **8720 KiB raw / 1840 KiB gzip** — under the 3 MiB
  free-plan Worker limit. `src/proxy.ts` bundles (adapter supports it
  experimentally since 1.20.3 — watch for issues).
- Deploys go through **Workers Builds** (Cloudflare builds the GitHub repo
  on Linux on every push), which sidesteps OpenNext's Windows caveats.
  `npm run deploy` also works from a wrangler-authenticated machine.
- Env vars: NEXT_PUBLIC_* are build-time (Build variables in Workers
  Builds settings); OPENROUTER_* / AI_DAILY_LIMIT_PER_USER are runtime
  variables/secrets on the Worker. The 55 s AI route is fine — Workers
  limits CPU time, not wall-clock; `maxDuration` is simply ignored.
- npm audit shows 7 moderate advisories, all inside the dev-only
  wrangler/miniflare toolchain — nothing ships to production.

## Final deployment checklist (handover section 12, Cloudflare version)

- [x] GitHub repo pushed: https://github.com/miiidev/plandulu
- [x] Cloudflare Workers Builds connected (build command
      `npx opennextjs-cloudflare build`, deploy `npx wrangler deploy`).
- [x] Runtime vars live in wrangler.jsonc (non-secret); deployed and bound.
- [x] **DEPLOYED 2026-12-02: https://plandulu.ahmad-syahmi3211.workers.dev**
- [ ] Owner: verify OPENROUTER_API_KEY is set as a Secret on the Worker
      (Settings → Variables and Secrets) — it is the only env var that does
      NOT live in the repo.
- [ ] Owner: verify the two NEXT_PUBLIC_* Build variables are set (Build
      settings) — if they were added after a build, retrigger a build.
- [ ] Supabase → Authentication → URL Configuration: Site URL = the
      workers.dev URL; Redirect URLs: keep `http://localhost:3000/**` and
      add `https://plandulu.ahmad-syahmi3211.workers.dev/**`.
- [ ] Sign in on a real phone; add to home screen (Android + iOS).
- [ ] Confirm sessions survive page reloads (the experimental proxy works
      in production).
- [ ] Section 2 "definition of done" walkthrough on the phone.

## Decisions made (Stage 1)

- **Next.js 16.4.6** was installed, so the session-refresh file is
  `src/proxy.ts` (Next 16 renamed `middleware.ts` → `proxy.ts`; the function
  is exported as `proxy`). The Supabase pattern inside is identical.
- The proxy only refreshes the session. Page protection lives in
  `src/app/(app)/layout.tsx` and in each API route (both verify with
  `supabase.auth.getUser()`), per the handover.
- After OAuth callback the app redirects to `/` (a Stage 1 placeholder home).
  The final /start vs /timetable routing decision happens in Stage 3/4.
- `@types/node` was upgraded to ^24 (Node 24 is installed; vitest 5 requires
  newer types than ^20).
- **Cache Components disabled**: the scaffold's Next 16 default
  (`cacheComponents: true` + `partialPrefetching`) conflicts with
  cookie-based auth during prerendering. Every page in this app is behind
  auth, so all pages are dynamic by design; classic dynamic rendering is
  simpler and predictable.
- The login form lives in `login-form.tsx` (client) and is wrapped in
  `<Suspense>` by `login/page.tsx`, because it reads search params
  (`?error=signin`) and Next requires a Suspense boundary for that on a
  statically prerendered page.
- Environment variable names follow the handover exactly, including
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase's newer docs call this the
  "publishable key" — it is the same value, the anon key).
- PWA icons are solid teal placeholder PNGs (192, 512, apple-touch 180).
  Replace with real art any time; no code changes needed.
- Repository: git initialized, initial scaffold commit + Stage 1 commit.

## Open questions

- None blocking. Owner to confirm Google sign-in works on a real phone
  (Stage 1) and to try the scheduler lab (Stage 2).

## Setup gotchas hit so far

- (2026-12-02, Vercel deploy) "Could not save" with
  `PGRST205: Could not find the table 'public.timetables' in the schema
  cache`: the schema WAS in place (tables, all 10 owner-scoped RLS
  policies, triggers, grants verified via the Supabase MCP) — PostgREST
  was serving from a stale schema cache. Fixed with
  `NOTIFY pgrst, 'reload schema'` (run via MCP execute_sql).
- (2026-12-02) The Supabase MCP in opencode was pointed at an OLD project
  (wpbknrubjxbdtucigapu, unreachable DB) while the app uses a different
  project. Fixed by updating project_ref in
  ~/.config/opencode/opencode.json (backup: opencode.json.bak-before-
  project-switch) and re-authenticating via /mcps.

- (Stage 1) "Unsupported provider: provider is not enabled" on sign-in:
  the Google provider toggle in Supabase (Authentication → Sign In /
  Providers) must be enabled AND the credentials saved — the toggle alone
  does not stick. Diagnose with
  `https://<project-ref>.supabase.co/auth/v1/authorize?provider=google`
  directly in the browser; if that still errors, it is a Supabase config
  issue, not the app.

## How to try F9 (owner) — reminders

One-time setup (do these in order):

1. **Generate VAPID keys** on your machine:
   `node scripts/generate-vapid-keys.mjs` → prints `VAPID_PUBLIC_KEY` and
   `VAPID_PRIVATE_KEY`. Keep the values secret.
2. **Set four secrets on Cloudflare** (Workers → plandulu → Settings →
   Variables and Secrets), and the same four on Vercel:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   (`mailto:you@example.com`), `CRON_SECRET` (any long random string).
3. **Run `supabase/schema-push.sql`** in the Supabase SQL editor
   (creates `push_subscriptions` with RLS + the two guarded
   SECURITY DEFINER functions).
4. **Store the cron secret in the database** (SQL editor, same value as
   the CRON_SECRET secret — never commit it):
   `ALTER DATABASE postgres SET "app.cron_secret" = '<CRON_SECRET>';`
5. Redeploy happens automatically on push; the Cron Trigger
   (`*/15 * * * *`) attaches to the Worker.

Testing on your phone:

1. Make a plan with a session starting in ~15–30 minutes.
2. Settings → **"Turn on session reminders"** → allow notifications.
3. Close the app. When the session's start minute arrives (the cron runs
   every 15 minutes), a push appears: "Time to study: <step>" with the
   plan and time. Tapping it opens /plan.
4. Settings → **"Turn off reminders"** → no more pushes; the subscription
   row is removed.

## How to try F8 (owner)

1. `/timetable` → tap **Grid** (see the feature report for the full
   walkthrough: drag-create, edge-resize, tap-to-name, Grid/List toggle).

## How to try Stage 6 (owner)

1. **Export**: sign in → Settings → "Export backup" → a file
   `assignment-divider-backup-<today>.json` downloads. "Last backup:
   today" appears.
2. **Import**: change or delete something (e.g. delete a plan via Delete
   my data, or edit your timetable), then Settings → Import backup →
   pick the file → you see a summary ("N plans · timetable with X
   classes") → "Replace my data" → your plans and timetable are restored
   exactly. Try an invalid .json file too — it must be refused.
3. **Delete my data**: Settings → "Delete my data" → confirm → plans and
   timetable gone (timetable screen empty again); usage counters are kept
   (your AI requests today still count).
4. **Backup nudge**: "Last backup: never" shows until the first export;
   after 7 days a nudge appears (localStorage — clearing browser data
   resets it, which is fine).
5. **Security headers**: `curl -sI https://<vercel-domain>` should show
   X-Content-Type-Options, Referrer-Policy, X-Frame-Options,
   Permissions-Policy and Strict-Transport-Security.
6. **Two-account test** (the last unchecked security item): see the
   security checklist above.
7. **Mobile**: walk the whole flow at 390 px width (Chrome dev tools or
   your phone) — no horizontal scrolling, all buttons ≥ 44 px.

## How to try Stage 5 (owner)

The full end-to-end flow (this is the Stage 5 acceptance):

1. `npm run dev` → sign in → make sure your timetable is set (or skipped).
2. /start → paste the real 18 December brief → "Make my plan".
3. Review → confirm any assumed dates → edit steps if needed →
   "Looks good, schedule it" → you land on **/plan** with real time slots.
4. On /plan: tick a session off (reload — it stays ticked); click **Move**
   on a session (it jumps to the next free slot, or "No free time before
   the deadline"); note the progress bars, the Overdue / Today / Upcoming /
   Later groups, and the overload banner if the work does not fit.
5. "Re-plan from now": overdue sessions disappear and remaining hours are
   rescheduled from the current time.
6. Make a second plan (e.g. manual mode) → the plan switcher appears in
   the header; switching plans changes what you see.
7. On your phone (Vercel): repeat the flow — that is the full acceptance.

## How to try Stage 4 (owner)

**One-time setup for the AI:** get an OpenRouter key at
https://openrouter.ai (sign in → Keys → Create key), then add to
`.env.local` (never commit it):

```
OPENROUTER_API_KEY=<your OpenRouter key, starts with sk-or- but do not paste it anywhere in the repo>
```

(Optional: `OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODEL`,
`OPENROUTER_DENY_TRAINING=true`, `AI_DAILY_LIMIT_PER_USER` — defaults are
in `.env.example`.) Restart `npm run dev` after editing.

1. Sign in → /start → paste your real 18 December brief → "Make my plan".
   Wait up to a minute ("This can take up to a minute.").
2. Review: check deliverables (badge "Assumed or missing, please confirm"
   on guessed dates — set/confirm them), edit step titles/hours, reorder
   with ↑/↓, assign steps to deliverables, open Warnings and Rubric
   (unverified quotes marked), then "Looks good, schedule it" → PREVIEW of
   sessions/overload (saving + the Plan screen arrive in Stage 5).
3. Manual mode: /start → "Fill it in myself" → add deliverables and steps
   yourself → schedule preview works the same. Also what you see if the AI
   fails/limit is hit.
4. Daily limit: set `AI_DAILY_LIMIT_PER_USER=1` in `.env.local`, restart,
   make one plan, then try again — you should get the limit message with
   the manual option. Reset for testing: Supabase dashboard → SQL editor
   → `delete from ai_usage where user_id = auth.uid();` won't work in the
   SQL editor (no auth context) — instead
   `truncate table ai_usage;` in the dashboard (dev only).
5. AI disabled: remove OPENROUTER_API_KEY → "Make my plan" → friendly
   failure offering manual mode.

## How to try Stage 3 (owner)

1. `npm run dev` → sign in → you should land on **/timetable** (first-time
   user with no timetable row).
2. Add a couple of your real classes (name, start, end), try adding one
   that overlaps an existing one (must show "Overlaps …" and refuse), try
   end-before-start (refused).
3. Try "Copy Mon to other days…" — check Tue/Thu, Copy: those days now
   hold the same classes; re-check Tue tab.
4. Set your study window and max hours per day; save. You should see
   "Saved ✓".
5. Reload the page (or sign out and in again): your timetable is still
   there. If you deployed to Vercel, sign in from another device/phone and
   confirm you see the same timetable (that is the Stage 3 acceptance).
6. Try "Skip for now": banner appears, sign out/in → you land on "/" not
   /timetable (a timetable row now exists).
7. Visit /dev/scheduler and swap the timetable JSON for your real one to
   see your actual free time being used.

## How to try Stage 2 (owner)

1. `npm run dev`, then open http://localhost:3000/dev/scheduler
   (development only — 404 in production and on Vercel).
2. Load preset "A: normal" → Run. You should see the exact sessions from
   the handover: Fri s1 08:00–09:00; Sat s1 08:00–10:00, s2 10:00–12:00;
   Sun s2 08:00–10:00, s3 10:00–12:00.
3. Try presets B (overload banner, 16 h short), C (sessions avoid the
   14:00–16:00 class), D (needsDate, null deliverable, splits), E (skipped
   timetable: 4 h weekend days), F (re-plan keeps the done session).
4. Edit any JSON field (add a class, change `now`, change `maxHoursPerDay`,
   mark sessions done) and Run again.
5. Click Move on any session: it jumps to the next free slot before the
   deadline (respecting classes, busy blocks, other sessions and the daily
   max), or shows "No free time before the deadline".

## Owner manual steps (do these to accept Stage 1)

### A. Create the Supabase project (once)
1. Go to https://supabase.com/dashboard → **New project**.
2. Name it (e.g. "assignment-divider"), set a strong database password,
   choose the region closest to Malaysia (e.g. Singapore) and the free plan.
3. When the project is ready, open **Project Settings → API** (or the
   **Connect** dialog). Note down:
   - **Project URL** → for `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → for `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (Never use the `service_role` key.)

### B. Run the database schema (once)
1. In the Supabase dashboard open **SQL Editor → New query**.
2. Paste the whole content of `supabase/schema.sql` from this repo.
3. Click **Run**. It should finish without errors.

### C. Enable Google sign-in (once)
1. In Supabase open **Authentication → Sign In / Providers → Google → Enable**.
2. In a separate tab, go to https://console.cloud.google.com:
   - Create (or pick) a project → **APIs & Services → OAuth consent screen**:
     choose External, fill the app name and your email as test user contact.
     Add your own and your coursemate's Gmail addresses as **test users**.
   - **APIs & Services → Credentials → Create credentials → OAuth client ID**:
     Application type **Web application**.
   - Authorised redirect URI (exactly):
     `https://<project-ref>.supabase.co/auth/v1/callback`
     where `<project-ref>` is the id from your Supabase project URL.
   - Copy the **Client ID** and **Client secret**.
3. Back in Supabase's Google provider panel, paste the Client ID and secret,
   then **Save**.

### D. Set the Supabase Auth URLs
In Supabase open **Authentication → URL Configuration**:
- **Site URL**: `http://localhost:3000` for now (switch to the Vercel domain
  after deploying — see F).
- **Redirect URLs**: add both:
  - `http://localhost:3000/**`
  - `https://<your-vercel-domain>/**` (add this again after you know the
    domain in step F).

### E. Local test (optional but recommended)
1. Copy `.env.example` to `.env.local` and fill in the two Supabase values
   from step A (leave the OpenRouter values empty for now — they are only
   needed from Stage 4).
2. `npm run dev`, open http://localhost:3000, sign in with Google, land on
   the placeholder page, sign out.

### F. Deploy to Vercel (once)
1. Create a GitHub repository (e.g. `assignment-divider`) and push this repo:
   `git remote add origin <your-repo-url>` then `git push -u origin main`.
2. In https://vercel.com → **Add New → Project → Import** the GitHub repo.
   Framework preset: Next.js (defaults are fine). **Deploy**.
3. After the first deploy open **Settings → Environment Variables** and add:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (from A)
   - `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`,
     `OPENROUTER_FALLBACK_MODEL`, `OPENROUTER_DENY_TRAINING`,
     `AI_DAILY_LIMIT_PER_USER` (only used from Stage 4, can wait)
   **Redeploy** after adding them.
4. Copy the Vercel domain (e.g. `https://assignment-divider.vercel.app`).
5. Back in Supabase (**Authentication → URL Configuration**) set:
   - **Site URL**: the Vercel domain
   - **Redirect URLs**: keep `http://localhost:3000/**` and add
     `https://<your-vercel-domain>/**`.
6. In Google Cloud, add the Vercel domain to the OAuth consent screen if
   prompted (no redirect-URI change is needed — Google only ever redirects
   to the Supabase callback URL).

### G. Accept on a phone
1. Open the Vercel link on an Android or iPhone browser.
2. Sign in with Google → you should land on the protected placeholder page.
3. Chrome/Android: menu → **Add to Home screen**; iOS Safari: Share →
   **Add to Home Screen**. The app should open standalone.
4. Sign out and confirm you return to the login page.

## What I must do at the end of every stage (for the agent)
Report: files created/changed, what passes (lint/test/build), how the owner
tests it, manual steps, assumptions, and update this file.
