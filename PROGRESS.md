# PROGRESS.md â€” PlanDulu

Updated at the end of every stage. Stages are defined in the handover
document (section 14); work one stage at a time and stop for the owner's
"next" between stages.

**Phase 1 (Stages 1â€“6) is complete. Phase 2 (next features) is specified
in `HANDOVER-PHASE2.md`** â€” features F1â€“F9, working rules, architecture
map, and gotchas.

## Layout Refinements: Review, Settings, Wide Screens (2026-12-08)

- **Review editor (`review-editor.tsx`)**: restructured — summary strip
  (deliverables / weight / steps / total hours), labeled field grid for
  deliverable date/time/weight, sectioned layout, and a skeleton loading
  state replacing plain "Loading…" text.
- **Settings (`settings-view.tsx`)**: two independent desktop columns
  (left: timetable link + preferences; right: reminders, backup & restore,
  danger zone) with the quick guide as a full-width row.
- **Wide screens (`now-view.tsx`, `plan-view.tsx`, `timetable-editor.tsx`,
  `loading.tsx`)**: the `lg:max-w-4xl…2xl:max-w-6xl` ladder simplifies to
  `lg:max-w-none` full-width columns; timetable gains two-column sections
  (.ics import + holidays, study hours + days off) and tactile card frames.
- All presentational; audit (build/tsc/lint/355 tests) green.

## Sign-in Arrival Choreography + Per-Navigation Settle (2026-12-08)

- **Login (`login-form.tsx`)**: the sign-in page is the app's one
  sanctioned entrance surface (marketing exception). Staggered arrival:
  navy showcase rises (320ms), white auth sheet follows (+60ms), then its
  contents — logo/heading, buttons, footnotes — stagger in 60ms steps
  (`pd-rise` keyframes, ~520ms total). Independent of the GhostWeek
  `signin-anim` loop, which continues on top.
- **App pages (`(app)/template.tsx`)**: every tab/route navigation now
  plays `pd-page-in` — a single 160ms fade + 4px rise ("set-down", not a
  sequence). Implemented via the Next.js template mechanism: it remounts
  on route change only; the (app) layout (auth guard, shell, plans fetch)
  persists, and same-segment navigations (plan?id=… → plan?id=…) do not
  remount, so in-page state and scroll survive. The navigation loading
  skeleton renders inside the wrapper, so the skeleton takes the entrance
  and page content swaps in without double-animation.
- Both are gated by `prefers-reduced-motion` (login skips to static, pages
  fall back to a 100ms fade) and the Settings animations toggle.

## iOS Launch Images, Branded 404, cron-job.org Trigger (2026-12-08)

- **iOS splash (`src/app/layout.tsx`, `public/apple-splash-*.png`)**: the
  manifest splash only covers Android — installed PWAs on iPhone launched
  to a white flash. Added 8 portrait `apple-touch-startup-image` links
  (modern @3x notch/Dynamic Island sizes + the @2x classics; ~208 KB
  total, fetched only by iOS at launch) rendering the logo + PlanDulu
  wordmark on Pandan green.
- **Branded 404 (`src/app/not-found.tsx`)**: replaces the default Next.js
  404 with a Pandan card — logo, "That page slipped out of the plan", and
  a tactile Back to Now button. Works signed in or not (outside the
  auth-gated (app) shell).
- **cron-job.org trigger (`src/app/api/push/cron/route.ts`)**: the owner
  now runs reminders via an external cron service (cron-job.org) pointed
  at the Vercel deployment. The route previously accepted POST only, but
  cron-job.org defaults to GET — both methods now run the same handler.
  Auth unchanged: `Authorization: Bearer <CRON_SECRET>` header, which must
  be configured in the service's request headers.
- README reminders section updated to match.

## Interaction Motion Polish Pass (2026-12-08)

A restrained pass within the DESIGN.md motion rules (state-conveying,
<250ms, no bounce-fest), on top of the existing tactile system:

- **Tab switches (`app-shell.tsx`)**: the newly active bottom-bar pill pops
  once (`pd-tab-pop`, 180ms, remounted via React key); the tablet rail pops
  its icon. Previously a bare background-color swap.
- **Next Up hero swap (`now-view.tsx`)**: when the hero session is ticked
  off, the next session rises into place (`pd-hero-in`, 220ms) instead of a
  hard content cut. Gated to mount-only during the post-tick window, so
  page loads and unrelated ticks never animate the hero.
- **Color dots (all pickers)**: selection ring eases in
  (`transition-[transform,box-shadow]`) instead of snapping.
- **Row press feedback**: Plan deliverable rows and Getting-started step
  rows now scale on `:active` like every other tactile control.
- **Rapid taps**: `touch-action: manipulation` on all interactive elements
  (kills double-tap-zoom pause when ticking sessions quickly).
- Both new keyframes are gated by `prefers-reduced-motion` and the
  Settings animations toggle.

## Cloudflare Removal — Vercel-Only Project (2026-12-08)

- **Deleted**: `wrangler.jsonc`, `open-next.config.ts`, `worker-cron.js`,
  `public/_headers` (Cloudflare Pages convention; security headers already
  live in `next.config.ts`), plus local-only `.open-next/`, `.wrangler/`
  and `.dev.vars` (never tracked; the secrets were already deleted with
  the Cloudflare project).
- **package.json**: uninstalled `@opennextjs/cloudflare` + `wrangler`,
  removed the `preview`/`deploy`/`upload`/`cf-typegen` scripts;
  `.gitignore` lost its cloudflare/open-next block. Deploys are now purely
  push-to-GitHub (Vercel Git integration).
- **Push reminders are currently OFF** (owner's choice): the 15-minute
  Cloudflare cron trigger is gone. `/api/push/cron` remains and is
  documented in the README — re-enable via a `vercel.json` cron (needs Pro
  for `*/15`) or an external cron service posting with the CRON_SECRET
  bearer header.
- **Docs**: README deploy sections and AGENTS.md stack line rewritten for
  Vercel; the cron route comment no longer references the Cloudflare
  trigger. Verified live after the OG deploy: `og-image.png` 200,
  `og:title` + `twitter:card` present.

## Link Previews: Open Graph Metadata + OG Image (2026-12-08)

- **`src/app/layout.tsx`**: the app had no Open Graph/Twitter metadata, so
  pasted links showed a stale cached title ("Assignment Divider") and no
  image. Added `metadataBase` (resolves from `NEXT_PUBLIC_SITE_URL` →
  Vercel's `VERCEL_PROJECT_PRODUCTION_URL` → `https://plandulu-one.vercel.app`
  fallback), full `openGraph` (title/description/siteName/url) and
  `twitter` (`summary_large_image`) blocks.
- **`public/og-image.png` (new, 1200×630)**: Pandan-green preview card with
  the logo, PlanDulu wordmark and tagline (Chrome-headless render, like the
  PWA icons).
- Scraper caches: WhatsApp/iMessage/Facebook cache previews per URL; use
  the Facebook Sharing Debugger to force a re-scrape after deploy.

## PWA Icons: Real Logo Instead of Green Squares (2026-12-08)

- **`public/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`**: the PNG
  icons were placeholder solid green squares, so the installed app's
  home-screen icon AND the PWA launch splash (generated from the manifest
  icon + name + background_color) showed "just a green square". Rasterized
  `plandulu-logo.svg` into exact 192/512/180 px PNGs (Chrome headless at a
  512 viewport with device-scale-factor downsampling; verified pixel
  dimensions and visual content). No manifest/layout changes needed —
  filenames and references are unchanged.

## Rename: Assignment Divider → PlanDulu (2026-12-08)

- **PWA install title (`public/manifest.webmanifest`)**: `name`/`short_name`
  now "PlanDulu" (was "Assignment Divider"/"Divider") — this is the label
  Android/iOS show under the icon on Add to Home screen. The Next.js
  metadata (`title`, `applicationName`, `appleWebApp.title`) was already
  PlanDulu.
- **Docs**: README, PRODUCT, AGENTS, HANDOVER-PHASE2, PROGRESS titles and
  the `supabase/schema.sql` header comment now say PlanDulu.
- **Calendar exports (`src/lib/calendar/ics.ts`)**: PRODID is now
  `-//PlanDulu//EN` (test updated). Backup export filenames keep the
  spec'd `assignment-divider-backup-YYYY-MM-DD.json` prefix (Stage 6
  format, tested); rename only if the owner wants it.

## Mobile Flow: Back Gesture Closes Sheets + Foreground Revalidation (2026-12-08)

- **`src/lib/useModalDismiss.ts` (new)**: `useModalDismiss(active, onClose)`
  pushes one history entry (`{ __modal, __modalId }`) when a sheet opens, so
  the Android back gesture / iOS swipe-back closes the sheet instead of
  navigating behind it or leaving the installed PWA. A button-close consumes
  its own entry in a microtask guard (only when our id is still on top), and
  the `popstate` handler only closes the sheet whose own entry was popped —
  so stacked sheets (modal → Steps sheet) never cascade-close each other.
  Wired into the vaul drawers (Quick Guide, Step Sheet, Busy Block) and the
  Week `schedule-item-modal` (back gesture runs the same FLIP exit animation
  as the close button). Deliberately NOT wired to inline `pd-collapse`
  confirm panels (delete confirm, push-today confirm): they are not
  modals, and hijacking back there would be inconsistent.
- **`src/lib/revalidate.ts` + `src/lib/useRevalidateOnForeground.ts` (new)**:
  pure `shouldRevalidate()` (30s freshness window, unit tested in
  `tests/revalidate.test.ts`) plus a client hook that silently refetches
  when the app returns to the foreground (visibilitychange, in-flight
  guard, errors swallowed, freshness clock started when the app goes
  hidden). Wired into Now, Week and Plan: Now/Week refetch all plans +
  timetable (`setDocs`/`setTimetable`/`setTt`), Plan refetches only the
  open plan; all skip while a mutation is in flight so optimistic state is
  never clobbered. No toasts, no spinners, no scroll jumps.
- A PWA left in the background overnight, or edited from another device,
  now shows current data the moment it is reopened.

## Expanded Subject / Course Palette (2026-12-07)

- **Four new hues (`types.ts`, `courseColors.ts`, `globals.css`)**: Extended
  `COURSE_COLOR_VALUES` with `rose` (Rose), `cocoa` (Cocoa), `olive` (Olive)
  and `violet` (Violet), each with `accent`/`bar`/`surface`/`border` tokens
  wired through new `--course-*` CSS custom properties. Keys are appended
  after the original six so every stored color stays valid and existing
  auto-assigned plans/subjects keep their hue.
- **Pickers wrap (`plan-view.tsx`, `timetable-editor.tsx`,
  `schedule-item-modal.tsx`)**: The color radiogroups now use `flex-wrap`
  (with `justify-end` on the inline rows) so all 10 swatches stay reachable
  at 390 px without horizontal scrolling; the timetable calendar picker
  already wrapped.
- **Tests (`tests/courseColors.test.ts`)**: Assertions now cover the 10-key
  palette, label mapping, distinctness, and palette-length-relative cycling.

## Light-Only Mode + Restored Subject Color-Coding (2026-12-07)

- **Removed dark mode (`globals.css`, `layout.tsx`, `userPrefs.ts`, `settings-view.tsx`, `tests/userPrefs.test.ts`)**: Locked the app to the light Pandan palette (`color-scheme: light`), removed `:root[data-theme="dark"]` and `[data-theme-switching]` rules, removed `theme` and `applyTheme` from `userPrefs` (legacy `localStorage` `theme` keys strip cleanly without breaking saved prefs), simplified the pre-paint `<head>` script to `animations` only, and removed the Theme selector from Settings.
- **Restored subject color-coding for schedule classes (`types.ts`, `courseColors.ts`, `nowView.ts`, `nowDeck.ts`, `timetableValidation.ts`, `timetable-calendar.tsx`, `timetable-editor.tsx`, `week-view.tsx`, `now-view.tsx`)**: Re-added optional `Class.color`, deterministic `classColorKeyFor()`, and per-subject color rendering + pickers across Timetable Grid, Timetable List, Week canvas + detail modal (`ClassCustomize`), and Now (timeline + Tomorrow preview), preserving colors on copy/paste/duplicate.

## UI/UX Audit Fixes: /review Overhaul, Dark-Safe Danger Tokens, Slate Classes & Week/Now Polish (2026-12-07)

Resolved all P0, P1, and P2 findings from the cross-page Playwright + source audit:

- **Semantic dark-safe danger tokens (`globals.css`, all 8 pages)**: Replaced every hardcoded `bg-red-*` / `border-red-*` / `text-red-*` utility across `/review`, `/plan`, `/settings`, `/start`, `/timetable`, `/login`, and `/dev/scheduler` with semantic `danger-bg`, `danger-border`, and `danger-text` tokens (0 raw `red-*` classes left in `src/app/`).
- **`/review` coloring & input overhaul (`review-editor.tsx`)**: Removed `btn-outline` from the Plan title `<input>`, added `bg-surface` to all deliverable/step/merge/warnings/rubric cards, standardized all inputs/selects/textareas to `border-2 border-line bg-background text-deep-navy focus:border-primary focus:bg-surface`, upgraded buttons to `h-10`/`h-11`, and swapped raw Unicode `↑`/`↓`/`⚠` for `lucide-react` icons.
- **Restored calm Slate fixed classes (`timetable-calendar.tsx`, `now-view.tsx`, `week-view.tsx`)**: FullCalendar class events and Tomorrow class preview now render in flat Slate (`bg-class` / `border-class-lip`) matching the legend, while Tomorrow study sessions render in each course's own color tint.
- **Fixed crushed `7d | 3d` toggle & 1-hour Week clipping (`segmented-control.tsx`, `week-view.tsx`)**: Added `shrink-0`, `min-w-[36px] px-2.5 whitespace-nowrap`, `h-9` sm height, and matched `rounded-[12px]` outer / `rounded-[8px]` inner radii; tightened 1-hour Week grid tiles (`durationMin <= 60`) to `line-clamp-1` without bottom time overflow.
- **Now, Plan, Start, Settings polish (`now-view.tsx`, `onboarding.ts`, `getting-started-card.tsx`, `plan-view.tsx`, `desktop-split.tsx`, `start-form.tsx`, `settings-view.tsx`)**: Moved `GettingStartedCard` into the desktop left column and auto-completed step 3 whenever `hasDoneSession` is true (+1 unit test in `tests/onboarding.test.ts`); upgraded Plan header actions (`min-h-10` + divider before Delete) and `h-11` confirm buttons; fixed Start desktop card border hierarchy + `h-11` sample brief button + Pandan `pdfNote`; upgraded Settings `Sign out` to `.btn-outline`.

## Polish Pass: Animated Flat Bars, Free AI Fallback, Settings Desktop
Layout, Animations Toggle, Red Danger Zone, Dark Contrast Fix (2026-12-07)

### 1. Animated flat progress bars

- New reusable client component **`(app)/progress-bar.tsx`**: strictly
  flat (square-ish 3px radius, tonal track, NO glossy highlight), with a
  one-shot **fill animation on mount** â€” renders at `scaleX(0)`, flips to
  the real value one frame after hydration so the 500ms ease-enter
  transform visibly fills the bar; later value changes animate through
  the same transition. Reduced motion and the new Animations toggle drop
  the transition via `.pd-bar-fill` CSS, so the bar appears instantly.
- Replaced all 6 hand-rolled bars (Now header, Focus card with white
  fill, StepSheet, Plan overall + per-deliverable, Week plan-health).

### 2. Free OpenRouter fallback model

- `POST /api/plan` now defaults **`OPENROUTER_FALLBACK_MODEL`** to
  **`meta-llama/llama-3.3-70b-instruct:free`** (OpenRouter free tier,
  strong general instruct model): when the primary free model fails
  (rate limits, downtime, unparsable/truncated JSON), the existing
  pipeline transparently retries with the fallback â env override kept.

### 3. Settings rearranged for computer view

- Explicit desktop columns via order utilities on the same cards:
  **left = Preferences (theme/animations/defaults/density) + Session
  reminders**, **right = Backup & restore + Delete my data + Sign out**;
  "Timetable & study hours" and the "How PlanDulu works" guide become
  full-width rows (guide as the footer). Mobile stacking order unchanged.
- Dropped the old `2xl:grid-cols-3` variant for a predictable 2-column
  desktop layout.

### 4. Animations toggle (device-local)

- New `userPrefs.animations` (default **on**) + `applyAnimations()` +
  the inline head script now also sets `<html data-animations="off">`
  pre-paint when stored off. CSS `[data-animations="off"]` suppresses
  the big motion (check-pop, shake, slides, disclosure glide, sign-in
  loop, pulse/spinners, bar fill) while keeping instant color/check
  feedback.
- Settings â Preferences gained an **Animations** switch ("Turn off for
  a calmer, faster app â great on older phones"), wired through
  `changePrefs` â `applyAnimations`.

### 5. Danger zone is unmistakably red

- Delete-my-data card: `border-2 border-danger/40 bg-danger/5` tinted
  frame, `text-danger` heading + confirm copy, and the idle **"Delete my
  data"** button is now the chunky red `.btn-danger` (was a green-tinted
  outline with red text).

### 6. Dark mode contrast FIXED (was blending)

- Root cause: dark `--surface` (#182623) was nearly identical to
  `--background` (#111b19), so cards melted into the canvas.
- Fix: canvas darkened to **#0C1310**, surfaces lifted to **#1B2A25**,
  `--stroke` raised to **#30473F** (crisp 2px frames), `--track`/
  `--grid`/`--primary-surface`/course surfaces all lifted above the
  canvas â cards now clearly pop (verified live: canvas rgb(12,19,16) vs
  card rgb(27,42,37)).

### Verification (final gate, 2026-12-07)

- `npm run lint` â€” 0 errors, 0 warnings. `npm run test` â€” 35 files,
  **350 tests passing**. `npm run build` â€” clean, 0 TypeScript errors.
- New `scripts/polish-check.mjs`: settings bundle compiled with the
  rearranged layout + red danger card + Animations toggle; Now screen
  live checks (flat 3px bar present, dark canvas â  card surface, 0
  overflow, 0 console errors); animations toggle e2e â prefs
  `{animations:false}` â `<html data-animations="off">` pre-paint, default
  â attribute absent. **All checks pass.** Full regressions:
  `final-check.mjs` **48/48**, `nowdeck-check.mjs` **12/12**,
  `motion-check.mjs` **12/12** (also caught + fixed a stale-`next`-build
  hydration mismatch by rebuilding). Screenshots in
  `.playwright-mcp/settings/`.

## Subject Color-Coding: Go-To University Schedule (2026-12-07)

Weekly CLASS blocks are now color-coded by subject â the missing piece to
make PlanDulu read like a real university calendar (previously every
fixed class rendered the same Slate grey while only study sessions had
course colors). Zero new dependencies, zero schema breaks: the color is
an OPTIONAL field on each timetable class and everything renders through
the existing dual-mode course tokens.

### How it works

- **Schema**: `Class.color?: CourseColorKey` (same 6-key enum as plans â
  Pandan/Lagoon/Berry/Sky/Leaf/Graphite). Optional, so every stored
  timetable row, backup, and old parse stays 100% valid. The enum
  declaration moved above `classSchema` in `types.ts` (declaration
  order), nothing renamed.
- **Auto-assignment** (`classColorKeyFor` in `courseColors.ts`, pure):
  distinct subject names sorted alphabetically map onto the 6 palette
  keys (cycling after 6), so a fresh or imported timetable is instantly
  color-coded with ZERO data writes. An explicit color on any class with
  a given name wins for the WHOLE subject (lecture + sections share the
  hue). Unknown name -> undefined -> neutral Slate fallback.
- **Rendering** (via `collectDayBlocks` attaching `courseColor` to class
  blocks â one change colors every surface): Week canvas tiles, Now feed
  class cards, the Now Command Deck's Tomorrow pill, and the FullCalendar
  grid editor (tinted tile + 3px left bar via `renderClassEvent`, accent
  text for AA) all colorize; uncolored classes keep the flat Slate look.

### Where students pick colors

- **Timetable editor (List skin)**: each class row gained a compact
  6-dot color radiogroup + "A" (auto) reset â picking a dot applies to
  every class with that subject name; a color dot indicator sits next to
  each class name.
- **Timetable editor (Grid skin)**: the drag-to-create/edit draft panel
  gained the same dots + Auto, with an "Applies to every ânameâ class"
  hint; FC events render tinted with subject-colored left bars.
- **Week canvas modal**: tapping a class block â "Subject color"
  disclosure (6 dots + Auto) that saves to the timetable optimistically
  (revert-on-failure) with a toast â colors never affect scheduling.
- Copies/duplicates/pastes inherit the subject color automatically at
  render time (by-name lookup), no data writes needed.

### Verification (final gate, 2026-12-07)

- `npm run lint` â€” 0 errors, 0 warnings. `npm run test` â€” 35 files,
  **350 tests passing** (+5: `classColorKeyFor` auto/explicit/same-name/
  cycle/unknown + class & timetable schema color validation; tomorrow
  preview asserts the auto-assigned subject color).
- `npm run build` â€” clean, 0 TypeScript errors.
- New `scripts/classcolor-check.mjs`: /dev/ui Week + /dev/calendar at
  390/834/1280 Ã— light/dark â€” **12/12 runs pass**: every class tile and
  FC event renders a non-Slate subject color (auto-assigned), 0px
  overflow, 0 console/page errors. Full regressions: `final-check.mjs`
  **48/48**, `nowdeck-check.mjs` **12/12**. Screenshots in
  `.playwright-mcp/classcolors/`.

## App Logo (2026-12-07)

- **`plandulu-logo.svg`** (Pandan rounded-square clock glyph, matching the
  palette exactly) moved from the repo root to **`public/plandulu-logo.svg`**.
- Replaces the three "PD" text placeholder badges with the real logo via
  `next/image` (`unoptimized` â€” it's a 884-byte SVG): the **desktop
  sidebar** wordmark (34px), the **tablet icon rail** home link (40px,
  keeps its tactile press), and the **sign-in screen** mark above the
  "PlanDulu" title (48px).
- Also registered as the **preferred favicon** in the root metadata
  `icons` list (SVG first, PNG fallbacks kept).
- Verified: asset serves 200 `image/svg+xml`, client bundle references
  it, login screenshot renders it cleanly at 390px; lint 0/0, 345/345
  tests, build green.

## Now Screen Upgrade: Today Command Deck & Actionable Workflow (2026-12-07)

The Now screen is now a genuine daily command deck: a responsive
2-column desktop layout, real study stats, a deadlines radar, a tomorrow
preview, quick busy-blocking, and a "+ Work ahead" pull â€” all built on a
new pure logic module with zero new stored shapes and zero new
dependencies, in the Pandan + Duolingo tactile design system.

### 1. Pure logic (`src/lib/nowDeck.ts`, 19 tests)

Zero React / I/O / `new Date()` â€” every function takes plain `YMD`
strings:

- **`upcomingDeadlines(plans, today, limit = 4)`**: deliverables with
      due dates across plans (course tag via `planShortLabel`, color via
      `assignPlanColors`, `daysLeft` via `daysBetween`, per-deliverable
      step progress via `isStepFinished`); skips 100%-finished
      deliverables (unless stepless); sorted by due date ascending
      (overdue first) and capped.
- **`studyMomentum(plans, today)`**: today's done/total minutes, week
      done/total session counts (Monâ€“Sun), and a real **streak** â
      consecutive done-days ending today, with the morning grace rule
      (falls back to yesterday when nothing is ticked yet today so the
      streak survives 9am), plus `studiedToday`.
- **`catchUpSummary(plans, today)`**: overdue not-done session count +
      unscheduled step hours (1 decimal) + `hasCatchUp`.
- **`tomorrowPreview(plans, timetable, today)`**: tomorrow via
      `collectDayBlocks` with shared classes/busy deduplicated exactly
      like `mergeDayTimelines`; returns class count, not-done session
      count, total study minutes, `firstClass`, and up to 2
      `topSessions` with course tag/color.
- **`findWorkAheadCandidate(plans, today, gap)`**: earliest upcoming
      not-done session (strictly after today) whose duration fits a free
      gap of â‰¥45m â nearest date, earliest start; `targetStart` snaps to
      the gap start rounded up to 15 minutes and the end must stay inside
      the gap; null otherwise.
- **`pullSessionIntoGap(...)`**: pure immutable single-session move
      (done flag and all other steps/sessions preserved).

### 2. Now screen (`now-view.tsx`)

- **Responsive 2-column layout** (`lg:grid
      lg:grid-cols-[minmax(0,1fr)_340px]`): today's timeline keeps an
      ideal readable column width on desktop instead of stretching;
      on `< lg` everything stacks (deck below the timeline).
- **Catch-Up Alert Card** (left column, above the timeline, earned Amber
      tokens only: `--urgent-bg/-border/-text`): "N overdue sessions ·
      Xh didn't fit" + tactile **"Re-plan into free time"** button that
      runs `replanAllPlans`, persists every affected plan optimistically
      and offers a full **Undo** (restores docs + re-persists).
- **Command Deck** (right column, `lg:sticky lg:top-5`):
  1. **Study Momentum** â 3 stat tiles (Today `1.5h / 6h`, This week
     `1/8 sessions`, Streak flame chip in Pandan tint when > 0 / calm
     track at 0) + an encouraging one-liner (locked-in / keep-alive /
     start-a-streak).
  2. **Upcoming Deadlines radar** â up to 4 clickable rows (course dot
     in `token.bar`, name + weight, mono `Fri 11 Dec · 4d left · 0/2
     steps` with Amber text when â‰¤2 days) that open the exact plan's
     **StepSheet**; "All plans â€º" link.
  3. **Tomorrow at a glance** â eyebrow `Tomorrow · Tue 8 Dec` + "Week â€º"
     link, summary line, Slate first-class pill, up to 2 session peeks
     with colored left bars.
  4. **Quick action** â `+ Block busy time` opens a smooth `.pd-collapse`
     inline form (label + start/end on today, defaulted to the next full
     hour) â `saveTimetable` + `replanAllPlans` + optimistic plan
     updates + toast.
- **"+ Work ahead" in free gaps**: each â‰¥45m gap row with a fitting
      future session renders the `+ Work ahead` pill (stacks cleanly at
      390px); clicking moves that session into the gap via
      `pullSessionIntoGap` + `applyToPlan` with a Sonner **Undo** toast.

### 3. Dev preview

`/dev/ui` sample data now exercises the whole deck: a 3-day streak
(done sessions yesterday + Monday), deadlines radar rows with partial
step progress, tomorrow's class + sessions, and a 1h future session that
fits today's free gaps for the work-ahead pull.

### Verification (final gate, 2026-12-07)

- `npm run lint` â€” 0 errors, 0 warnings. `npm run test` â€” 35 files,
  **345 tests passing** (19 new in `tests/nowDeck.test.ts`: sorting,
  overdue handling, finished-deliverable skipping, limit caps, streak
  grace/gap rules, catch-up rounding, tomorrow dedup, work-ahead fit/snap
  and immutability). `npm run build` â€” clean, 0 TypeScript errors.
- New `scripts/nowdeck-check.mjs` (kept as the reusable harness): at
  390/834/1280 Ã— light/dark â€” **12/12 runs pass**: 2-column layout
  verified live at 1280 and clean stacking at 390, radar row â StepSheet,
  `+ Work ahead` â toast, `+ Block busy time` â `.pd-collapse`, 0px
  overflow, 0 console/page errors.
- Full suites re-run: `final-check.mjs` **48/48**, `motion-check.mjs`
  **12/12**. Screenshots in `.playwright-mcp/nowdeck/`.

## Duolingo Tactile Flat Redesign + Pandan Palette (2026-12-07)

Full visual redesign into Duolingo's tactile flat language on the exact
**Pandan** palette â€” deep Pandan #0E6B53 primary, neutral grey #F5F6F5
canvas, Slate #DCE2E8 fixed classes, earned Amber urgency, Duolingo-bright
support hues for courses. Zero feature/logic/AI/auth changes; token names
and the 6 `COURSE_COLOR_KEYS` enum values are unchanged, so every stored
Supabase row and JSON backup stays 100% valid.

### 1. Exact Pandan tokens (light + dark)

- **Light**: neutral grey canvas #F5F6F5 (NOT cream), Ink text
      #16211D, Pandan primary #0E6B53 (6.5:1 on white), Pandan tint
      #E2F1EA, Slate classes #DCE2E8, warm-grey strokes #DBE2DE, Amber
      urgency trio (#FEF6E7 / #F3D29A / #7A3A06), Red #C62828 danger.
- **Dark**: Duolingo dark charcoal tuned to Pandan â€” #111B19 canvas,
      #182623 surfaces, lifted Pandan #148A6B primary (AA white text),
      deep tinted course surfaces, bright course accents.
- **New tokens** mapped through `@theme inline`: `--primary-lip`,
      `--primary-ink`, `--label-on-primary`, `--stroke-lip`,
      `--danger-lip`, `--urgent-bg/-border/-text`, `--class-lip`,
      `--class-time` (+ utilities `text-primary-ink`,
      `border-primary-lip`, `text-label-on-primary` via arbitrary-value
      syntax, `border-class-lip`, `text-class-time`, `btn-*` classes).
- Motion tokens and all motion utilities (`.pd-collapse`,
      `.pd-check-pop`, `.pd-shake`, slides, theme-switch guard) carried
      over unchanged.

### 2. Duolingo tactile component system

- **Typography**: `Inter` â†’ **Nunito** (500â€“800, `--font-nunito`) in
      `layout.tsx`; Roboto Mono + `.tabular` kept for all times/dates;
      global `h1`/`h2` rule: `font-weight: 800; letter-spacing:
      -0.015em`. Button labels are extrabold with 0.01em tracking via
      the button classes.
- **Signature push-down buttons** (`globals.css`):
      `.btn-pandan` (Pandan fill, `--primary-lip` 2px sides + 4px bottom
      lip, `hover:brightness(1.06)`, `active: translateY(2px)` + lip
      compresses to 2px at 100ms), `.btn-outline` (white fill,
      `--stroke-lip` lip), `.btn-danger` (Red + `--danger-lip`), and
      `.btn-hero` (white key on Pandan for Next up / Focus actions).
      Swept across every primary/secondary/danger CTA (~60 buttons):
      Week Re-plan all, all save/confirm CTAs, login Continue with
      Google, modal Mark done, Settings import/delete, timetable add/copy,
      empty-state CTAs, sidebar "+ New brief".
- **Chunky flat cards**: all 1px/12px section frames â† `border-2
      border-line rounded-[16px]` (grep-verified 0 shadows/gradients);
      modal â† `rounded-[18px] border-2`; the three vaul sheets â†
      `rounded-t-[18px] border-2 border-line`.
- **Duolingo active frames**: bottom-tab icon pill, tablet-rail items and
      desktop sidebar rows now use `border-2 border-secondary
      bg-primary-surface` when active and `border-2 border-transparent`
      when idle (zero layout shift on tab switch); labels flip to
      `font-extrabold text-primary-ink` on tint.
- **Chunky progress bars**: all 6 bars are now `h-3.5` (14px) rounded
      tracks with `scaleX()` Pandan fills and the crisp inner glossy
      highlight (`inset-x-1.5 top-0.5 h-1 bg-white/25`).
- **Calendar & timeline**: Next Up hero cards (Now + Week inspector) are
      solid Pandan with `border-2 border-primary-lip border-b-4` lips and
      `--label-on-primary` metadata; planned sessions use Pandan tint
      (single plan) or the 6 bright course tokens (multi-plan) with 2px
      frames + 3px bars at `rounded-[10px]` (grid) / `rounded-[14px]`
      (Now feed); fixed classes are flat Slate with `--class-lip`
      bottom lip, `--class-time` time text and 10px radius (grid events
      included); done sessions are flat track with 2px frames; the
      now-line is a crisp 2px Pandan line with a 10px dot; urgency
      banners use the exact `--urgent-bg/-border/-text` Amber tokens
      (grep: 0 raw `amber-*` utilities left).
- **FullCalendar**: Slate events at 10px radius, `--class-lip` inset
      hairline, Pandan drag highlight `rgba(14, 107, 83, 0.16)`.
- **Sign-in**: drenched deep Pandan (`bg-navy`) showcase with
      Pandan-tinted ghost blocks (mint classes, Leaf/Sky/Berry session
      bars, white hero) + chunky tactile Continue with Google button and
      framed "Try without an account".
- **Metadata**: `themeColor` / `theme_color` â†’ `#0E6B53`;
      `background_color` â†’ `#F5F6F5`.

### 3. Course colors

- Labels renamed: **Pandan** (default), **Lagoon**, **Berry**, **Sky**,
      **Leaf**, **Graphite**; `accent`/`bar`/`surface`/`border`
      fallbacks updated to the exact light hexes; keys unchanged. Tests
      assert distinct accents+bars, the new labels, Pandan as the
      default, and zero Amber (#B45309) / Red (#C62828) collisions.

### Verification (final gate, 2026-12-07)

- Legacy hex grep: #363953, #25273D, #C5C5E7, #F5F5FA, #3B4998, Summer
      Pop hexes, `zinc-*`, `amber-*` â€” **0**; shadows/gradients/blur/
      `transition-all` â€” **0**.
- `npm run lint` â€” 0 errors, 0 warnings. `npm run test` â€” 34 files,
      **326 tests passing**. `npm run build` â€” clean, 0 TypeScript
      errors.
- `scripts/final-check.mjs`: **48/48 checks pass** (/login, /dev/ui
      Now/Empty/Week/Modal/Guide, /dev/calendar Ã— 390/834/1280 Ã—
      light/dark) â€” 0px horizontal overflow, 0 console/page errors,
      themes verified live (canvas rgb(245,246,245) light, rgb(17,27,25)
      dark). Screenshots confirm the exact Pandan #0E6B53 primary, chunky
      border-b-4 push-down buttons, #E2F1EA planned sessions, #DCE2E8
      Slate classes, Nunito rounded headings, Amber urgency chips, all 6
      course color dots, and clean dark surfaces
      (`.playwright-mcp/final/`).

## Motion & Micro-Interactions Pass (2026-12-07)

Tactile feedback, directional continuity and smooth transitions across
every screen (Linear / Things 3 / Amie discipline) with **zero new
dependencies** â€” pure CSS transitions, one-shot `@keyframes`, a
`grid-template-rows` disclosure and lightweight React state. All rules
enforced: GPU-composited properties only (transform/opacity/colors), no
`transition-all` (grep: 0), no width/height animations (progress bars
re-plumbed to `scaleX`), routine UI under 260ms, never `ease-in`, paired
scrim+modal timing, no permanent `will-change`, no mount-stagger
gratuitous motion, and `prefers-reduced-motion: reduce` swaps spatial
movement for instant changes / 100ms opacity fades while keeping
user-triggered color feedback.

### 1. Shared motion tokens & utilities (`globals.css`)

- Motion tokens in `:root`: `--ease-enter` / `--ease-move` /
      `--ease-drawer` + `--dur-press/fast/med/panel` (120â€“240ms).
- **`[data-theme-switching]` guard**: while set, all transitions are
      suppressed so Light/Dark/System flips land in ONE clean frame â€”
      `SettingsView.changePrefs` sets the flag, applies the theme, forces
      a reflow and removes it on rAF.
- **`.pd-collapse`**: smooth collapsible disclosure
      (`grid-template-rows: 0fr â†’ 1fr` + opacity, 240ms/160ms), inner
      div `overflow: hidden`; closed content carries React 19 `inert` so
      nothing hidden is focusable.
- **One-shot tactiles**: `.pd-check-pop` (200ms micro-spring on newly
      checked badges), `.pd-shake` (220ms validation shake, re-keyed per
      attempt), `.pd-slide-next`/`.pd-slide-prev` (180ms directional
      entrances, reduced-motion â†’ 100ms opacity fade).

### 2. Screen upgrades

- **2.1 GPU progress bars**: all 6 progress bars (Now header, Focus
      card, StepSheet, Plan overall + per-deliverable, Week Plan health)
      now `origin-left scaleX()` over 300ms ease-enter (0 width
      transitions remain).
- **2.2 Tactile ticks + in-place confirmations + validation shake**:
      session/step ticks pop the circular check badge (only on the
      JUST-ticked transition â€” the Now feed tracks `lastTickedId`, the
      StepSheet predicts the toggle from current props so sheet opens /
      failed writes never animate) and rows transition
      background/border/color/opacity at 160ms. "Copy summary for
      WhatsApp" and "Copy {day} to other days" swap Copy â†’ Check +
      "Copied" in place for 1600ms with a pop. Validation shake wired
      into start-form brief errors, review-editor merge + save issues,
      and timetable class/busy/day-off issues (re-keyed per failed
      attempt).
- **2.3 Sliding segmented control**: new pure
      `(app)/segmented-control.tsx` (role="group" + aria-pressed,
      touch-manipulation, absolute indicator translated via
      `translateX(activeIndex * 100%)` at 200ms `--ease-move`). Used for
      the Week 7d|3d switch, Timetable List|Grid skin, and the Settings
      Theme / Buffer / Focus cadence / Week density selectors.
- **2.4 Directional transitions + smooth filtering (Week)**: `slideDir`
      state ("next"/"prev") set by week `<`/`>`, "Today" and the 3-day
      slice arrows; the day-columns container is keyed by
      `weekStart-visibleWindow` and re-mounts with
      `.pd-slide-next`/`.pd-slide-prev`. Every grid tile transitions
      transform/opacity/background/border at 180ms so dimming,
      un-dimming and focus pills feel fluid. ScheduleItemModal: paired
      240ms open / 170ms close FLIP with the scrim, "Customize course"
      glides via `.pd-collapse`.
- **2.5 Smooth disclosures**: `.pd-collapse` now wraps the Now "Push
      rest of today" confirm, the Plan delete confirmation + WhatsApp
      summary preview, the Timetable copy-day / duplicate-class / .ics
      import preview panels, and the Review "+ Add another brief" merge
      form.
- **2.6 Navigation & focus polish**: bottom tabs, tablet rail items,
      desktop sidebar nav rows and sidebar plan cards gained
      `transition-[background-color,color,transform]` +
      `active:scale-[0.96]` tactile response. The Focus status dot
      pulses only while running (frozen when paused, dropped under
      reduced motion) and the 50/10â†”25/5 pill transitions cleanly.

### Verification (final gate, 2026-12-07)

- Animation hygiene: `transition-all` / `transition: all` â€” **0**;
      `transition-[width|height]` â€” **0**; no permanent `will-change`
      (the modal's JS applies it only during FLIP and clears it); every
      new keyframe has a reduced-motion override.
- `npm run lint` â€” 0 errors, 0 warnings. `npm run test` â€” 34 files,
      **326 tests passing**. `npm run build` â€” clean, 0 TypeScript
      errors.
- New `scripts/motion-check.mjs` (kept as the reusable harness): rapid
      7dâ†”3d toggling, Dim classes, course filter pills, week `<`/`>` +
      Today navigation, 3-day slice arrows, ScheduleItemModal
      open/Customize/close, and the Push-rest disclosure â€” at
      390/834/1280 in BOTH normal motion and
      `emulateMedia({ reducedMotion: "reduce" })`: **12/12 runs pass** â€”
      0px horizontal overflow, 0 console/page errors, 0 stuck opacity
      states after rapid clicks, dark theme applied, disclosure verified
      closed via computed `grid-template-rows: 0px` + opacity.
- `scripts/final-check.mjs` re-run: **48/48 checks pass** (all screens
      Ã— 390/834/1280 Ã— light/dark), screenshots in
      `.playwright-mcp/motion/` and `.playwright-mcp/final/`.

## Summer Pop Palette + Modern Flat Pixel-Perfect UI Pass (2026-12-07)

Full re-theme to the **Summer Pop** brand palette (Jasmine #FFE588,
Tangerine #F79D65, Strawberry #F35252, Aquamarine #5EF2D5, Cool Sky
#60B5FF) with a modern flat engineering-craft pass (Amie's joyful flat
blocks, Cron's hairline grid discipline, Things 3's 4px/8px rhythm,
Linear's 1px structural precision). Zero feature/logic/route/schema
changes: token names, `COURSE_COLOR_KEYS` enum, Supabase rows and JSON
backups all stay 100% valid.

### Part 1 â€” Summer Pop tokens (light + dark)

- **Core tokens (`globals.css`)**: light = warm sunlit ivory canvas
      (#FFFDF7) with deep Cool Sky primary (#1A66C9); dark = deep
      coastal midnight (#101724) with vibrant Cool Sky (#2573D9).
      `--class` is the exact Jasmine #FFE588 (light) / a deep
      Jasmine-tinted #3D351B (dark). `--urgent`/`--danger` are the deep
      Tangerine/Strawberry inks in light and the exact bright hexes in
      dark. One documented AA calibration: light `--secondary` nudged to
      #D8EDFF (spec #CFE7FF) so hero eyebrow labels on `bg-primary`
      clear 4.5:1. Two known dark-mode deviations (inherent to a
      single-token primary that doubles as text color, noted in
      globals.css): hero eyebrow labels ~3.6:1 and `text-primary` chips
      on `bg-primary-surface` ~3.0:1.
- **Course palette**: every course gained a `--course-*-bar` CSS custom
      property â€” the exact 5 Summer Pop hexes (Cool Sky, Aquamarine,
      Tangerine, Strawberry, Jasmine + Coastal Slate fallback) as bars
      and dots, with calibrated AA `accent` inks for course-code text.
      `CourseColorToken` gained `bar`; labels renamed (Cool Sky /
      Aquamarine / Tangerine / Strawberry / Jasmine / Slate). Enum keys
      unchanged. 20 UI usages switched from `accent` to `bar` (left
      bars, filter dots, legend dots, swatches, modal strips); text
      labels keep `accent`.
- **FullCalendar**: flat Jasmine events with 6px radius, ProReg
      `inset: 3px 4px`, theme-aware 1px inner hairline (deep-ink in
      light, Jasmine glow in dark), Cool Sky 22% highlight.
- **Sonner**: strictly flat (surface + 1px stroke, `box-shadow: none`).
- **Hardcoded hex cleanup**: `viewport.themeColor` #1A66C9; manifest
      theme/background colors; the enlarged Week modal scrim is flat
      `bg-[#101724]/42` (no backdrop-blur); all three vaul sheets use
      `rgba(16, 23, 36, 0.42)` scrims; ghost-week login showcase now
      pops Jasmine/Aquamarine/Cool Sky/Tangerine blocks on the
      coastal-night canvas; dev-harness zinc classes tokenized; new
      `.class-ring` utility (theme-aware 1px inset for class tiles);
      `::selection` re-tinted.

### Part 2 â€” Modern flat pixel-perfect craft

- **Strictly flat elevation**: 0 `shadow-*`, 0 gradients, 0
      `backdrop-blur` anywhere in `src/` (grep-verified); separation is
      tonal contrast + `1px solid var(--stroke)` hairlines only.
- **Radius scale snapped everywhere** (417 scripted changes, then
      hand-tuned): calendar blocks/inline chips 6px (all 5 Week grid
      tile kinds + FullCalendar events); buttons/inputs/segmented
      controls/sidebar active rows 8px; section cards/modals/inspector
      cards/Now feed cards 12px; bottom sheets `rounded-t-[16px]`;
      `rounded-full` only on pills/dots/checkboxes.
- **Typography scale**: h1 `20px/24px bold -0.02em`; h2 `15px/20px
      semibold -0.015em`; body `text-sm` â†’ `13px/20px` (leading kept);
      card titles 13px/18; mono metadata stays 11px tabular.
- **Buttons/CTAs**: primary CTAs normalized to `h-11 rounded-[8px]
      bg-primary text-white hover:bg-navy active:scale-[0.98]` with
      explicit `transition-colors` / `transition-[transform,opacity]`
      (0 `transition-all` left).
- **Week canvas**: hairline 1px grid in a `md:rounded-[12px]` card,
      ProReg 6px breathing gap preserved, session tiles carry
      `border-l-[3px]` in `token.bar`, flat `token.surface` +
      `token.border`; class tiles flat Jasmine + `class-ring`; Done in
      flat track; crisp 2px now-line with a dead-centered 6px dot.
- **ScheduleItemModal**: crisp `rounded-[12px] border border-line
      bg-surface` (no shadow), 4px top Summer Pop bar, snappy 220ms
      open / 160ms close FLIP.

### Verification (final gate, 2026-12-07)

- Code hygiene greps: legacy navy/lavender hexes (#363953, #25273D,
      #C5C5E7, #F5F5FA, #EEF0FA, #3B4998) = 0; `shadow-`/`bg-gradient`/
      `backdrop-blur`/`transition-all`/raw `zinc-`|`slate-` = 0.
- `npm run lint` â€” 0 errors, 0 warnings.
- `npm run test` â€” 34 files, **326 tests passing** (courseColors suite
      rewritten for the `bar` token + Summer Pop labels; schema
      backward-compat assertions kept).
- `npm run build` â€” clean production build, 0 TypeScript errors.
- `scripts/final-check.mjs` extended (Now/Week/Modal/Guide/Now-empty +
      **/login** + **/dev/calendar**) at 390/834/1280 Ã— light/dark:
      **48 checks, all passing** â€” 0px horizontal overflow, 0 console
      errors, 0 page errors; themes applied live (ivory #FFFDF7 /
      midnight #101724); screenshots confirm flat 1px borders, 6/8/12px
      geometry, high-contrast Jasmine class blocks, Cool Sky CTAs, all
      5 Summer Pop course blocks and clean dark surfaces
      (`.playwright-mcp/final/`).

## Workflow Cleanup, Functional Personalization & Interactive Guide (2026-12-07)

Three-phase pass: friction removal across first-run onboarding and
multi-plan saving, habit-based personalization with dark mode, and a
60-second walkthrough layer. All pure logic in `src/lib/` with unit tests;
every phase ended with lint + tests + build green.

### Phase 1 â€” User workflow cleanup

- **Reserve existing plans when saving a brief (1.1)**: new pure
      `scheduleWithExistingPlans` (`src/lib/schedule/multiPlan.ts`) â€” the
      Review editor's save now loads every other active plan
      (`loadAllPlans`, errors degrade to none), excludes the plan being
      edited, and passes their not-done sessions as `reserved` into
      `schedule()`. A new brief can no longer double-book a slot another
      plan holds until "Re-plan all" runs. Tests: +3 (no overlap with
      another plan's sessions; `excludeId` frees the edited plan's own
      slots; kept the existing replanAllPlans suite).
- **New plans land on /week (1.2)**: saving a NEW brief routes to `/week`
      with a sonner toast "Plan scheduled on your week" + a "View rubric"
      action linking to `/plan?id=â€¦`; editing a saved plan still routes
      to `/plan?id=`. Desktop `/start` (D2): the right pane now shows a
      scannable **"What PlanDulu extracts"** card (Deliverables & weights,
      Due dates, Estimated hours, Rubric links + privacy note) with a
      subtle "Fill it in yourself" button that swaps in the embedded
      ReviewEditor â€” the confusing blank manual editor is gone
      (`start/desktop-split.tsx` client split; `start/page.tsx` server).
- **Guided first-time timetable onboarding (1.3)**: when `isNew`,
      `/timetable` shows a compact "Step 1 of 2 Â· Add your weekly
      classes" banner with **"Skip for now â†’"** (saves
      `skippedTimetable()` and navigates to `/start`); after the user
      saves â‰¥1 class a prominent **"Next: Paste your first brief â†’"**
      button links to `/start`.
- **Mobile /plan access + overload banner (1.4)**: the Week mobile header
      gains a compact **"Plans â€º"** link; a compact amber overload banner
      ("Xh didn't fit before Fri 18 Dec â€” check Plan details â€º", matching
      PlanHealthCard styling) shows above the mobile grid whenever
      overload entries exist, linking to the owning plan.
- **Actionable Undo + quick busy block (1.5)**: ticking or moving a
      session on Now/Week now fires a sonner toast with an **Undo**
      action that optimistically reverts the owning plan and persists via
      `updatePlan`. `/week` gains a **"+ Busy"** pill (mobile toolbar) and
      button (desktop filter bar) opening `week/busy-block-sheet.tsx`
      (vaul drawer: date/start/end/label, `busyIssues` validation) that
      saves the timetable and runs `replanAllPlans` in one step with
      revert-on-failure.

### Phase 2 â€” Functional personalization & dark mode

- **Study rhythm presets (2.1)**: new pure `src/lib/studyPresets.ts`
      (Early bird 08:00â€“20:00/3h/morning, Balanced 09:00â€“22:00/4h/
      afternoon, Night owl 11:00â€“23:45/4h/evening, all 15m breaks).
      `detectStudyPreset` highlights the matching preset; `applyStudyPreset`
      preserves classes/daysOff/busy untouched. 3-card selector at the top
      of the timetable "Study hours" section. `preferredTime` schema
      gained an **"afternoon"** value (additive â€” old rows valid);
      `freeTime.ts` now lifts blocks from 12:00 to the front for it, and
      the manual row gained an "Afternoons" button. Tests: +4.
- **Per-course nickname + color from /week (2.2)**: optional
      `PlanData.shortLabel` (1â€“16 chars, backward-compatible); new pure
      `planShortLabel(title, data)` (custom nickname â†’ course code) now
      drives Week/Now filter pills and block course tags. The enlarged
      Week modal gained an expandable **"Customize course"** row: the
      6-dot `COURSE_COLOR_KEYS` picker + short-name input, saved
      optimistically to the owning plan. `/plan` shows the same short
      name input beside its color picker (saves on blur/Enter). Tests: +1.
- **Local user preferences (2.3)**: new pure `src/lib/userPrefs.ts` â€”
      Zod-validated, SSR-safe localStorage prefs (`theme`,
      `defaultBufferDays` 0â€“3, `defaultFocusPreset` 50/10|25/5,
      `weekMobileSpan`, `weekDimClasses`, `weekDensity`). Wired:
      `aiPlanToPlanData`/`emptyManualPlanData` take a
      `defaultBufferDays` option (callers pass the pref, default still
      1); Now/Week focus sessions start on the preferred preset; /week
      restores and re-persists span/dim/density (Week grid density:
      compact 40px/h vs spacious 54px/h). Settings gained a
      **Preferences** section (Theme System/Light/Dark, buffer, focus
      timer, grid density). Tests: +5.
- **Dark mode with zero flash (2.4)**: calibrated dark palette under
      `:root[data-theme="dark"]` in `globals.css` (deep navy/slate, no
      pure black; `color-scheme: dark`). An inline `<head>â€¦<script>` in
      `layout.tsx` resolves the stored theme (or `prefers-color-scheme`)
      BEFORE first paint. Course colors moved to CSS custom properties
      (`--course-*-accent/surface/border`, defined for BOTH modes with
      light fallbacks in `courseColors.ts`) so every calendar card,
      modal chip and dot flips themes instantly with zero flicker.
      FullCalendar + Sonner pick the tokens up automatically. Deviations
      from the spec sheet (for WCAG AA text): `--secondary` dark =
      #E3E7F6 (hero labels are text-secondary on bg-primary #5D6494,
      needs â‰¥4.5:1; spec's #434973 measures ~1.8:1) and `--urgent`/
      `--danger` lightened for dark surfaces. Also added a fixed **`--navy`**
      token: `--deep-navy` flips to near-white as the strongest TEXT
      color in dark, so fixed navy surfaces (login canvas, PD tiles,
      button hovers, modal scrim) moved from `bg-deep-navy` to `bg-navy`
      (identical in light; #434973 in dark, white text 8.7:1). Hardcoded
      switch-track `#D6D6E3` and modal header hexes tokenized.

### Phase 3 â€” Walkthrough & on-demand quick guide

- **Sample brief (3.1)**: new pure `src/lib/sampleBrief.ts` â€” a clearly
      marked Malaysian-university sample (~800 chars: BEN 3223
      individual report, deliverables/weights, rubric, APA 7th) whose due
      date is computed 11 days ahead of `today` so it never goes stale.
      **"Try a sample brief"** button beside the PDF upload on `/start`
      fills the textarea in one tap. Tests: +4.
- **Getting-Started checklist (3.2)**: new pure `src/lib/onboarding.ts`
      (milestones from REAL data: hasTimetable = a saved row, hasPlan =
      plans > 0, hasInteracted = localStorage flag set by ticking a
      session or opening a block modal; dismissed flag hides it
      permanently). New `(app)/getting-started-card.tsx`: compact 3-step
      card on top of Now and Week â€” steps link to `/timetable`, `/start`
      or "Tap a block"; completed steps check off; 44px Dismiss button +
      "?" Quick Guide trigger. Tests: +5.
- **On-demand Quick Guide (3.3)**: new `(app)/quick-guide-sheet.tsx` â€”
      a vaul drawer (StepSheet styling) with the 4 scannable sections
      (paste privately / scheduled backward / multiple courses / when
      life happens). Entry points: a **"How PlanDulu works"** row on
      Settings, **?** icon buttons in the Now and Week empty states and
      inside the Getting-Started card (self-contained
      `QuickGuideTrigger`).

### Verification (final gate, 2026-12-07)

- `npm run lint` â€” 0 errors, 0 warnings.
- `npm run test` â€” 34 files, **325 tests passing** (was 303; +22 new:
      multiPlan +4 incl. scheduleWithExistingPlans, studyPresets +4,
      userPrefs +5, planShortLabel +1, sampleBrief +4, onboarding +5;
      minus adjusted appearance-era counts).
- `npm run build` â€” clean production build, 0 TypeScript errors.
- Security grep â€” `service_role`: 0; `console.*`: 0 in src; AI
      provider: OpenRouter only (`src/lib/ai/providers.ts`); brief text
      never stored or logged (sample brief is marked and only fills the
      textarea).
- Visual (new `scripts/final-check.mjs`, run against `npm run start`):
      /dev/ui at 390/834/1280 Ã— light/dark = 36 checks, all passing â€”
      0px horizontal overflow everywhere, 0 console errors, 0 page
      errors; dark tokens verified live (body bg #11131E vs #F5F5FA);
      Getting-Started card, Quick Guide sheet, the enlarged Week modal
      with the course color/nickname editor all render cleanly
      (screenshots in `.playwright-mcp/final/`).

## Multi-Assignment Color-Coding, Anti-Clutter & Timetable Spacing Pass (2026-12-07)

Added multi-course visual clarity, calendar clutter controls, class
duplication/copy-paste, and ProReg-style subject breathing room:

- **ProReg-style spacing (`week-view.tsx`, `globals.css`)**: Added a 6px
  visual gap between back-to-back classes and study sessions (`top+3px`,
  `height-6px` on `WeekGrid`, and `inset: 3px 4px !important; height: auto
  !important;` on `.plandulu-fc .fc-timegrid-event-harness >
  .fc-timegrid-event`).
- **Class duplicate & copy/paste (`timetable-editor.tsx`,
  `timetable-calendar.tsx`, `timetableCalendar.ts`)**: Added per-class
  duplicate, copy-to-clipboard, and paste-to-day/time actions across both
  the Grid and List timetable editors with full `classIssues` overlap
  validation.
- **Per-plan course color-coding (`src/lib/courseColors.ts`,
  `src/lib/schedule/types.ts`, `week-view.tsx`, `now-view.tsx`,
  `plan-view.tsx`, `app-shell.tsx`, `(app)/layout.tsx`)**: Curated 6-color
  academic palette (`indigo`, `teal`, `plum`, `ocean`, `forest`, `slate` â€”
  deliberately avoiding Amber `#B45309` and Red `#DC2626`) stored as
  optional `PlanData.color` (backward-compatible with old rows/backups),
  with deterministic auto-assignment via `assignPlanColors` and a 6-dot
  `Calendar color` radiogroup picker on `/plan`. Planned sessions render a
  3px colored left accent bar + ultra-soft tint while fixed classes stay
  calm flat lavender (`#C5C5E7`) and Next Up stays solid primary with a
  course dot. Desktop sidebar `Active plans` and filter pills show matching
  course dots.
- **Focus-filter "Dim others" mode (`week-view.tsx`, `now-view.tsx`)**:
  Selecting a course pill dims other courses' blocks to 25% opacity instead
  of hiding them so students can still see why slots are occupied.
- **Week-to-week navigation & deadline badges (`weekView.ts`,
  `week-view.tsx`)**: Added `< Â· Today Â· >` week stepping (`weekOffset`),
  clickable `Due` badges on deadline day headers (opening `StepSheet`), and
  a `"Due this week"` summary strip.
- **Anti-clutter controls (`week-view.tsx`)**: Added 1-tap `Dim classes`
  toggle (softens fixed classes into subtle dashed outlines) and a mobile
  `7d | 3d` toggle (`Today + next 2 days`, slidable) for spacious narrow-
  phone reading.
- **Unit tests (`tests/courseColors.test.ts`, `tests/weekView.test.ts`)**:
  Added coverage for palette guarantees, deterministic auto-assignment,
  schema backward compatibility, `weekOffset`, `deadlines`, and
  `courseColor` propagation.
- **Smooth-enlarge Week schedule modal (`schedule-item-modal.tsx`,
  `src/lib/flipOrigin.ts`, `week-view.tsx`, `tests/flipOrigin.test.ts`)**:
  Every Week canvas block (study sessions, Next Up, completed sessions,
  fixed classes, and busy blocks) is now tappable and smoothly enlarges
  out of its exact grid position via a GPU-composited FLIP transform
  (`cubic-bezier(0.22, 1, 0.36, 1)`, paired open/close timing,
  `prefers-reduced-motion` safe) into a full-detail modal showing the
  untruncated title, plan/deliverable/due metadata, date/time/duration,
  and 44px quick actions (Mark done / Undo, Focus, Move to next free slot,
  Steps sheet, or Edit in timetable). Also wrapped `/review` in `<Suspense>`
  and deduplicated `usePathname()` in `AppShell`.

## Full Figma Revamp & UX Pass (2026-12-07, Figma `93:2`)

Completed an end-to-end visual and UX revamp against the Figma "Revamp â€”
PlanDulu UI" page (`93:2`: R1â€“R10, T1, D1â€“D3, F1â€“F4) with zero hardcoded
layout pixel math or demo data and vetted open-source libraries
(`lucide-react`, `vaul`, `sonner`, `@radix-ui/react-switch`, `clsx`,
`tailwind-merge`, `@fullcalendar/*`):

- **Tokens & typography (`globals.css`, `layout.tsx`)**: AA-compliant
  `--muted` (`#6B6D84`), `--color-stroke` alias alongside `--color-line`,
  `Inter` + `Roboto Mono` (`tabular-nums`), `#F5F5FA` canvas body,
  palette-themed Sonner toasts, brand metadata updated to `PlanDulu`.
- **Adaptive shell (`app-shell.tsx`, `(app)/layout.tsx`)**: Full-bleed
  white header strips across all screens; mobile bottom tab bar with
  primary-surface pill; 76px tablet rail (`T1`); 232px desktop sidebar
  (`D1`/`D2`, visible on `/start`, showing real `Active plans` cards with
  due date & % plus authenticated user display name + `MYT Â· UTC+8`).
- **Sign-in (`R1`/`D3`)**: Percentage-based responsive `GhostWeek` in a
  translucent frame (zero hardcoded pixel column widths; immediately
  populated at initial paint); fixed `D3` desktop 50/50 split with full
  deep-navy editorial pitch left and full-bleed white auth panel right.
- **Now (`R2`/`R8`/`F2`)**: Replaced clipping absolute-positioned day
  blocks with an event-driven chronological timeline (`grid-cols-[50px_1fr]`)
  so the Next Up hero never clips buttons, gutter labels never wrap, active
  blocks show an inline `Now` pill, `R8` renders the flat teaching card
  inside real free gaps between classes, and `F2` Focus Mode adds preset
  switching (`50/10` / `25/5`) + dedicated `"Need to stop early?"` card.
- **Week (`R3`/`F1`/`T1`/`D1`)**: Responsive CSS Grid + percentage canvas
  showing all 7 days cleanly from `390px` to `1280px+` (0px horizontal
  overflow), live computed remaining hours (`Xh left this week`), inline
  header actions, filled-primary Next Up card on both Tablet `T1` and
  Desktop `D1`, deduplicated `Later today` feed (free gaps + classes +
  sessions), and full-height persistent white right inspector pane on `D1`.
- **Step Sheet (`R9`) & core flows (`R4`â€“`R7`, `D2`, `F4`)**: Visible
  grabber, real per-step scheduled dates/times, fixed `/plan` step-sheet
  toggle to update both `step.done` and its sessions; `D2` desktop unified
  header + 2-column Brief/Review workspace; `R7` Settings header with real
  email + Sign out, timetable summary card, side-by-side Backup actions;
  `F4` wider `max-w-3xl` Timetable layout + real Malaysian holiday preview
  chips.
- **Multi-plan bug fix (`nowView.ts`, `weekView.ts`)**: Deduplicated shared
  timetable `class` and `busy` blocks when merging multiple plans (fixing
  duplicate class cards and React duplicate-key warnings); added unit
  regression tests (+2 tests, 300/300 passing).

## Phase 3: Week UI implementation (from Figma, started 2026-12-06)

The Figma file "PlanDulu-UI" (page "Week UI") is the design source;
`DESIGN.md` at the repo root is the binding code-side transcription.
Stages, each ending with lint + tests + build green and this file updated:

- [x] **W-1: Foundation** â€” DONE (2026-12-06). Navy + lavender tokens in
      `globals.css` (`--primary #363953`, `--secondary #C5C5E7`,
      `--background #F5F5FA`, `--deep-navy #25273D`, plus derived
      `--primary-surface/--stroke/--track/--grid/--faint/--muted`, all
      mapped through `@theme inline`; utility classes `bg-primary`,
      `border-line`, `text-muted`, etc.). Sticky header + pill nav
      removed; new fixed bottom tab bar
      (`src/app/(app)/bottom-nav.tsx`, client, 4 tabs: Now `/`, Week
      `/plan`, Brief `/start`, Settings `/settings`, active-state via
      usePathname, 44px targets, safe-area padding). All teal classes
      swapped mechanically per DESIGN.md's mapping (class blocks on the
      timetable grid are now the secondary/deep-navy language; the
      plan-view gradient progress bar is solid primary; button
      `shadow-sm` dropped for flat fills). manifest + viewport
      theme colors updated. Temporary "Timetable â€º" link added on /plan
      (lost its nav pill; the Week screen absorbs it in W-3).
      Verification: lint clean, 219/219 tests, build green.
- [x] **W-2: Now screen** â€” DONE (2026-12-06). `/` is now a day timeline:
      new pure module `src/lib/nowView.ts` (unit tested, 13 tests) builds
      one day's blocks (classes, busy, sessions), picks the next-up hero
      (first not-done session not fully past), hour-aligns the display
      window (8:00â€“22:00 default, extended around real blocks), and
      computes free-time gaps â‰¥30 min around the now-line. The page
      (`src/app/(app)/page.tsx`, client) renders the timeline at 44px/hour
      with a mono time gutter, done blocks (strike + check) above the
      now-line, the hero as a filled-primary tappable block ("Mark done"
      writes through `updatePlan`, same semantics as /plan), class blocks
      in secondary/deep-navy, session blocks in primary-surface, dashed
      free-time gaps, and the now-line (2px primary + dot + mono chip,
      refreshed every 30s). Empty state: classes-only timeline + teaching
      card ("No plans yet" â†’ /start). Plan header shows title, nearest due
      date in mono, progress bar. Sign-out removed from Home (it lives in
      Settings). Verification: lint clean, 232/232 tests, build green.
- [x] **W-3: Week canvas** â€” DONE (2026-12-06). New `/week` screen: the
      whole current week (Monday start, 7 columns matching the timetable
      grid) with classes, busy blocks and plan sessions on ONE grid.
      Refactored `nowView.ts` to export `collectDayBlocks` + `promoteHero`
      (behavior unchanged, tests still green); new pure `weekView.ts`
      (6 tests) builds per-day blocks, today-only hero, shared hour-aligned
      window, weekend/later counts and totals. The client view
      (`week-view.tsx`) renders at 30px/hour with a mono gutter, day
      headers (today highlighted), class blocks in lavender, sessions in
      primary-surface, done with strike + dot, hero in primary, the
      now-line on today's column, legend, "Tap a session to tick it. Hold
      to move." **Tap toggles done; 450ms hold moves** the session via
      `moveSession` (scroll cancels the hold at 8px movement, context menu
      suppressed, keyboard/tap still toggle); Re-plan pill calls `schedule`.
      Bottom nav Week tab now `/week`; Now screen links "View the week â€º"
      â†’ `/week?id=`; temporary Timetable link removed from /plan ("Edit
      timetable â€º" lives on /week). /plan and /timetable remain fully
      functional (management + drag-to-draw editing); merging timetable
      editing INTO the canvas is deferred polish. Verification: lint
      clean, 238/238 tests, build green with /week route.
- [x] **W-4: Brief + Review flow mode** â€” DONE (2026-12-06). Tab bar hides
      on `/start` and `/review` (flow mode per DESIGN.md); both screens
      get back-chevron headers (44px `â€¹` via `router.back()`, 16px title,
      13px sub). /start retitled "New brief" with the design copy, submit
      button "Read my brief" (loading: "Reading your briefâ€¦"), privacy
      line under it, date value in mono. /review retitled "Check what we
      read"; the save action is now a **sticky bottom bar** ("Save and
      schedule" / "Save & re-schedule" in edit mode) â€” full-bleed, top
      border, always visible while scrolling; the redundant bottom
      "Back to the brief" link removed (header chevron covers it).
      Both screens' zinc classes swapped to the token system
      (border-line, text-muted, text-foreground, bg-track; ~70
      replacements); amber urgent pair and red error pair kept. All
      editing functionality unchanged. Verification: lint clean, 238/238
      tests, build green.
- [x] **W-5: Settings + Appearance (identity color)** â€” DONE (2026-12-07).
      New pure `src/lib/appearance.ts` (9 tests, incl. WCAG contrast guards:
      white-on-base and soft-on-base â‰¥ 4.5:1 for all six colors): palette
      Navy (default, = shipped tokens) / Plum / Teal / Blue / Forest /
      Slate, each mapping to the three cascading CSS vars (`--primary`,
      `--secondary`, `--primary-surface`). `TimetableData` gained an
      OPTIONAL `appearance: { color }` field (old rows and backups stay
      valid; code falls back to navy). New client
      `AppearanceProvider` wraps the whole (app) tree: loads the color
      once per session, sets the CSS vars on the wrapper div â€” every
      `bg-primary`/`border-secondary`/etc. utility in every screen follows
      the user's color automatically. Class blocks were split to a STATIC
      `--class` token (`bg-class`, 5 usages: Now + Week + timetable grid)
      so fixed commitments stay lavender and distinct from the plan.
      Settings gained the Appearance section: six swatches (radiogroup,
      44px, selected = ring + check), optimistic live apply through the
      context + persist via `saveTimetable` (reverts with an error notice
      on failure), and a live mini-preview rendered with the real tokens
      (done row, class block, session block, now-line, hero). Settings'
      remaining zinc classes swapped to tokens. The avatar spec is
      deferred to W-7 (avatar library) where rendering exists.
      Verification: lint clean, 247/247 tests, build green.
- [x] **W-6: Sign-in** â€” DONE (2026-12-07). The drenched deep-navy variant
      (W11 design): `login/page.tsx` is a full-bleed `bg-deep-navy` canvas;
      `login-form.tsx` keeps ALL auth logic (Google OAuth redirect, F6
      anonymous try-first with timetable-aware routing, the ?error=signin
      flag, session-exists skip) and renders the white sheet (20px top
      radius): PD tile, "PlanDulu", "One brief in. Your week, planned.",
      "Continue with Google" / "Try without an account", the trust line,
      the detailed trial explainer, "Made for Malaysian university
      students". New `ghost-week.tsx`: the product as the pitch â€” a
      miniature 7-column week (classes, sessions, done, hero, now-line)
      drawn in translucent whites on navy, static demo data, aria-hidden.
      **The 4-beat loop is pure CSS** (globals.css, ~1KB): 7.2s cycle â€”
      empty week holds, "BEN 3223 Individual Report" chip lands, sessions
      stagger in (180ms apart), "Market data" ticks off (mutes + check
      draws), everything fades and loops; ease-out-expo only. Base styles
      ARE the static final state, so `prefers-reduced-motion: reduce`
      simply drops the animation and keeps the full design. Verified
      live at 390px via Playwright screenshot (ghost canvas + sheet
      rendering correctly). Gates: lint clean, 247/247 tests, build green.
- [x] **W-7: Avatar library** â€” DONE (2026-12-07). New `Avatar` component
      (`src/app/(app)/avatar.tsx`): the flat geometric engine from the
      Figma as ONE scalable SVG with layered anatomy â€” shoulders, neck,
      hair or hijab (hood + side drapes over the shoulders), face, ears,
      long-hair drapes, bun, cap, headband, headphones, glasses with
      arms. 7 kinds Ã— 4 skin tones, ZERO image assets. Two variants:
      "full" (tint bg + identity-colored outfit/scarf, for pickers) and
      "mark" (identity-color bg + white silhouette, for headers â€” the
      W14 design). `TimetableData.appearance.avatar = { kind, skin,
      glasses }` (optional, old rows valid; default short/tan/no-glasses;
      the outfit color IS the identity color â€” one setting drives both,
      per the W13 design). Settings "Your mark" section (inside the
      Appearance card): 64px live preview + label, 7 kind tiles (44px,
      radiogroup, ring-selected), 4 skin swatches, glasses toggle â€”
      same optimistic save/revert pattern as the color row. The Now
      header shows the 34px mark avatar (link â†’ Settings) next to the
      plan title. Deviation from the Figma noted: the library is a
      Settings section rather than a bottom sheet (same function,
      simpler interaction); the sheet can be layered on later if wanted.
      Tests: avatar defaults/fallback/schema-rejects (+4, incl. labels
      and skin hex guards). Gates: lint clean, 251/251 tests, build
- Verification: lint clean, 251/251 tests, build green.

## Revamp Stage B (in progress, started 2026-12-07)

- [x] **B-F1: Multi-assignment unified scheduling** â€” DONE (2026-12-07).
      New pure `src/lib/schedule/multiPlan.ts` (6 tests): `courseTagOf`
      (course-code pills), `reservedSessionsFrom`, and `replanAllPlans`
      (Option B: plans processed by nearest confirmed due date, every
      OTHER plan's not-done sessions reserved via the new optional
      `reserved?: Session[]` input on `schedule()` â€” a test PROVES zero
      double-booked slots across 3 plans). `nowView.ts` gained
      `collectDayBlocks` plan tagging (`planId`, `courseTag`,
      `visualVariant: tinted|outlined`) + `mergeDayTimelines` (earliest
      hero wins); `weekView.ts` now accepts multiple plans. UI: Now and
      Week load ALL plans server-side (`loadAllPlans`), show filter
      pills ("All plans (N)" + course tags) when >1 plan, blocks carry
      course tags + alternating tinted/outlined styles, tap/hold write
      back to the OWNING plan optimistically, and Week's header button
      becomes "Re-plan all". Verification: lint clean, 258/258 tests,
      build green.
- [x] **B-F2: Focus timer + partial completion + "Push rest of today"** â€”
      DONE (2026-12-07). New pure `src/lib/focusTimer.ts` (13 tests):
      active-milliseconds clock (pause/resume/reload-safe via a
      localStorage-backed FocusState), 50/10 and 25/5 work/break phase
      walking, countdown formatting, `applyPartialProgress` (full log â†’
      done; partial log snaps to 15-minute increments and SPLITS the
      session â€” logged part stays done in place, the remainder is
      re-planned by the scheduler's partly-done-step semantics; overtime
      extends the done block), and `buildPushTodayBlock` (one-off busy
      block covering [now, studyWindowEnd]). Now UI: the Next Up hero
      gains "Start session â–¸"; while focusing, a full countdown card
      (phase + mm:ss, session progress bar, Pause/Resume, +30m, âœ“ Mark
      done, "Log Xm & reschedule the rest â€º" â€” which splits + re-plans
      from now + persists, reverting on failure). The timeline hero
      shows "In progress" while focusing. Header action "Push rest of
      today â€º" with inline confirm: appends the push block to the
      timetable (persisted via saveTimetable), re-plans ALL plans, and
      surfaces lost-hours warnings. Verification: lint clean, 271/271
      tests, build green.
- [ ] **B-F3: Group ownership + WhatsApp copy** â€” `owner` on ScheduleStep,
      schedule() skips non-"Me" steps, `whatsappSummary.ts` + tests,
      owner chip editor on Review/Plan, "Your share" totals, clipboard
      copy.
- [ ] **B-F4: Timetable .ics import + Malaysian holidays** â€” pure
      `parseIcs.ts` (RRULE weekly expansion, TZ handling) +
      `holidays/malaysia.ts` (2026â€“2027 curated) with tests; /timetable
      import card + holidays toggle.

## Revamp Stage A (2026-12-07): responsive shell + revamped UI

- **DESIGN.md**: added the responsive-shell spec (bottom bar / 76px
  tablet rail / 232px desktop sidebar with Active plans list, flow
  hiding, D2/D3 desktop behaviors).
- **Adaptive shell** (`app-shell.tsx` replaces `bottom-nav.tsx`):
  mobile bottom tab bar with primary-surface active pill; tablet 76px
  icon rail (PD mark, tabs, avatar mark at bottom); desktop 232px
  sidebar (PD + PlanDulu wordmark, "+ New brief" CTA, nav links with
  active primary-surface row, Active plans list capped at 5, avatar +
  "MYT Â· UTC+8" footer). Layout server-fetches plans + avatar for the
  sidebar; main content gets `md:pl-[76px] lg:pl-[232px]`; screens own
  their max-widths (Week widens, others stay max-w-md centered).
  Flow screens hide all variants.
- **Now (R2)**: eyebrow header ("WED 10 DEC Â· TODAY"), due pill
  ("Due Fri 18 Dec Â· 8d left"), progress row with "Plan details â€º",
  36px avatar mark; CLASS pill on class blocks; Next Up hero with right
  deliverable meta ("Final report Â· 60%") and TWO actions â€” Mark done +
  Move (moveSession, same as Week); planned sessions are tap-to-tick
  buttons with a tick circle. Optimistic tick/move.
- **Week (R3)**: header with "Timetable â€º" + "Re-plan" buttons (no
  floating pill); meta "N of M done"; today header = primary pill
  ("W 10") + today column tint; legend (Class/Planned/Next up/Done) +
  "Tap to tick Â· Hold to move" hint; weekend/later note.
- **Plan (R4)**: plan switcher select (or title) + Edit/Rename/Delete
  text actions with inline delete confirm; Progress card (overall
  hours/percent + per-deliverable rows with due date + step counts);
  earned amber overload banner; rubric alignment panel with amber
  "consider adding time" warnings; session lists removed (they live on
  Now/Week) â€” overdue summary + needs-a-date panel kept.
- **Brief/Review (R5/R6)**: step pills ("1 of 2" / "2 of 2"); dashed
  browser-only PDF card; Review sticky save bar (kept); desktop (D2):
  /start renders Brief + Review side-by-side on lg (manual/self-fill
  review inline; AI-read still navigates to /review).
- **Sign-in (R1/D3)**: desktop 50/50 split â€” navy ghost-week showcase
  left, white auth panel right, verified via Playwright at 1280px.
- **Settings (R7)**: swatches evenly distributed (grid-cols-6).
- Verification: lint clean, 251/251 tests, build green.

## Revamp Stage B (2026-12-07): high-impact student features

- [x] **B-F1: Multi-assignment unified scheduling** â€” DONE (2026-12-07).
      New pure `src/lib/schedule/multiPlan.ts` (6 tests): `courseTagOf`
      (course-code pills), `reservedSessionsFrom`, and `replanAllPlans`
      (Option B: plans processed by nearest confirmed due date, every
      OTHER plan's not-done sessions reserved via the new optional
      `reserved?: Session[]` input on `schedule()` â€” a test PROVES zero
      double-booked slots across 3 plans). `nowView.ts` gained
      `collectDayBlocks` plan tagging (`planId`, `courseTag`,
      `visualVariant: tinted|outlined`) + `mergeDayTimelines` (earliest
      hero wins); `weekView.ts` now accepts multiple plans. UI: Now and
      Week load ALL plans server-side (`loadAllPlans`), show filter
      pills ("All plans (N)" + course tags) when >1 plan, blocks carry
      course tags + alternating tinted/outlined styles, tap/hold write
      back to the OWNING plan optimistically, and Week's header button
      becomes "Re-plan all".
- [x] **B-F2: Focus timer + partial completion + "Push rest of today"** â€”
      DONE (2026-12-07). New pure `src/lib/focusTimer.ts` (13 tests):
      active-milliseconds clock (pause/resume/reload-safe via a
      localStorage-backed FocusState), 50/10 and 25/5 work/break phase
      walking, countdown formatting, `applyPartialProgress` (full log â†’
      done; partial log snaps to 15-minute increments and SPLITS the
      session â€” logged part stays done in place, the remainder is
      re-planned by the scheduler's partly-done-step semantics; overtime
      extends the done block), and `buildPushTodayBlock` (one-off busy
      block covering [now, studyWindowEnd]). Now UI: the Next Up hero
      gains "Start session â–¸"; while focusing, a full countdown card
      (phase + mm:ss, session progress bar, Pause/Resume, +30m, âœ“ Mark
      done, "Log Xm & reschedule the rest â€º" â€” which splits + re-plans
      from now + persists, reverting on failure). The timeline hero
      shows "In progress" while focusing. Header action "Push rest of
      today â€º" with inline confirm: appends the push block to the
      timetable (persisted via saveTimetable), re-plans ALL plans, and
      surfaces lost-hours warnings.
- [x] **B-F3: Group ownership + WhatsApp copy** â€” DONE (2026-12-07).
      `ScheduleStep.owner` added (optional; missing = "Me" via
      `allocate.stepOwner`); `schedule()` skips teammate-owned steps
      entirely (preserved untouched, no sessions generated, no hours
      counted â€” tested). New pure `src/lib/whatsappSummary.ts` (4 tests):
      bold-title markdown grouped by owner with hours. Review gains a
      per-step owner chip; Plan gains "Your share: Xh Â· Teammates: Yh" +
      "Copy summary for WhatsApp" (clipboard with copied feedback).
- [x] **B-F4: Timetable .ics import + Malaysian holidays** â€” DONE
      (2026-12-07). New pure `src/lib/calendar/parseIcs.ts` (6 tests):
      minimal RFC 5545 parser (folded lines, UTC â†’ MYT +8h,
      TZID=Asia/Kuala_Lumpur, RRULE WEEKLY with BYDAY expansion, one-off
      events skipped, zero new dependencies). New pure
      `src/lib/holidays/malaysia.ts` (4 tests): curated 2026â€“2027 federal
      holidays (lunar dates flagged as approximations) +
      `mergeHolidayDaysOff`. /timetable gains a dashed ".ics import" card
      (parse â†’ count preview â†’ Add/Cancel) and a "Malaysian public
      holidays" toggle that merges holidays into days off (removable in
      the editor).
- [x] **Stage C: library adoption + architecture** â€” DONE (2026-12-07).
      **FullCalendar adopted** for the timetable editor's Grid skin
      (evaluation: FullCalendar v6.1.22 â€” React 19 peer âœ“, MIT select/
      drag/resize free, active; Schedule-X gates drag-and-drop behind
      premium; react-schedule-selector stale + styled-components dep).
      New `timetable-calendar.tsx` (dynamic import, ssr:false â€” Stage C
      bundle goal): weekly-template model anchored to the current week
      via pure converters in `lib/timetableCalendar.ts` (7 tests:
      classâ†”event mapping, week-start, Sunday wrap, HH:MM formatting);
      drag-to-create (select), drag-to-move, resize, click-to-edit all
      library-supported; classIssues validation with revert-on-conflict;
      draft modal kept (name/day/start/end + delete). Old hand-rolled
      `timetable-grid.tsx` removed (~650 lines). FullCalendar themed to
      the locked palette in globals.css (fc-* CSS vars: grid/track
      borders, class-block event colors, muted gutter labels, template
      today-highlight removed). **Stage C verification:** lint clean,
      293/293 tests (28 files), build green; calendar chunk lazy-loaded.
- [x] **Stage C: architecture** â€” request-cached auth
      (`src/lib/supabase/auth.ts`, React cache() around getUser() â€”
      layout + child pages share ONE round trip per request), shared
      optimistic helper (`src/lib/storage/optimistic.ts` + runOptimistic
      used by week-view/now-view applyToPlan), lazy PDF extraction
      (start-form dynamic import), a11y audit (44px targets, roles,
      reduced motion, keyboard fallbacks) â€” all recorded below and in
      the Stage C section.

## Revamp Stage C (2026-12-07): architecture & performance

- [x] **Request-cached auth**: new `src/lib/supabase/auth.ts` â€” React
      `cache()`-wrapped `getVerifiedUser()` (still a real server-side
      `supabase.auth.getUser()`, per the phase-1 security rule). The
      (app) layout, /now, /week and /settings all verify through it, so
      the layout and its child pages share ONE getUser round trip per
      HTTP request instead of two. Used by every server page; no page
      relies on cookie-only checks.
- [x] **Lazy PDF extraction**: `start-form.tsx` now dynamic-imports
      `@/lib/pdf/extract` inside the file handler â€” pdfjs-dist leaves the
      initial route bundle (verified via next build route output).
- [x] **Shared optimistic helper**: `src/lib/storage/optimistic.ts`
      (`runOptimistic`: apply â†’ persist â†’ revert-with-notice). Used by
      week-view's and now-view's `applyToPlan` (the owning-plan write
      path shared by tick/move/partial-log); plan-view's `applyChange`
      follows the same pattern with its snapshot history.
- [x] **A11y & ergonomics audit**: all new controls â‰¥ 44px tap targets
      (44px swatches/tiles/tabs); radiogroup/switch roles + aria-checked
      on pickers; aria-current on tabs; aria-labels on all icon-only and
      compound-label buttons (tap-to-tick/hold-to-move semantics); no
      horizontal overflow at 390px (pills scroll within `-mx-4 px-4`
      overflow-x-auto rows); muted text token `#6B6D84` (5.0:1) where AA
      body contrast is required; `prefers-reduced-motion` handled for
      the sign-in loop and skeleton pulses; keyboard operability
      preserved (native buttons/links/inputs â€” the only pointer-only
      interaction, hold-to-move, has a tap fallback: tap toggles, and
      moving is available on /plan).

## UI Revamp â€” Figma 93:2 "Revamp â€” PlanDulu UI" (2026-12-07)

Implemented the full revamp across mobile (390) / tablet (834) / desktop
(1280+) against the new Figma page, on top of Stages Aâ€“C. All existing
functionality, pure logic and tests preserved.

### Library adoption (decisions)

- **ADOPTED**: `vaul` 1.1.2 (MIT, ~10 KB, wraps Radix Dialog) â€” R9
  Deliverable Step Sheet (swipe-to-dismiss, focus-trapped, 20px top radius
  + grabber + rgba(37,39,61,.35) scrim per DESIGN.md).
- **ADOPTED**: `@radix-ui/react-switch` 1.4.3 (MIT, ~3 KB) â€” Settings
  "Session reminders" and the /timetable "Malaysian public holidays"
  toggles (44Ã—26 pill, primary on, accessible by default).
- **ADOPTED**: `lucide-react` 1.88 (ISC, tree-shaken per-icon) â€” replaced
  the hand-coded inline SVGs in `app-shell.tsx`.
- **ADOPTED**: `clsx` + `tailwind-merge` (MIT, ~4 KB) â€” new `cn()` helper
  (`src/lib/cn.ts`).
- **ADOPTED**: `sonner` 2.0.8 (MIT, ~10 KB) â€” non-blocking toasts
  ("Moved to â€¦", "All plans re-planned", "Copied for WhatsApp",
  "Logged Xm â€” the rest was re-planned"), themed in globals.css, bottom-
  center above the tab bar. Error notes stay inline with role="alert".
- **REJECTED for this pass**: `@radix-ui/react-select` (the Plan switcher
  keeps a native `<select>` â€” mobile-native picker, zero JS) and
  `@radix-ui/react-tabs` (the F4 List|Grid toggle is two aria-pressed
  buttons in a segmented group â€” lighter than a dialog-based tab list).
- Bundle guard: `wrangler deploy --dry-run` = **2024.52 KiB gzip** of the
  3000 limit (was ~2024 before; the additions are tiny + tree-shaken).

### Foundation

- Fonts: `next/font/google` **Inter** (400â€“700) + **Roboto Mono**
  (400â€“600) replace Geist; `--font-sans`/`--font-mono` remapped; new
  `.tabular` utility (font-variant-numeric) applied to times, dates,
  durations, percentages and countdowns.
- `<body>` fixed: `bg-background text-foreground` (was bg-white
  text-zinc-900).
- Revamp Rule #1: `(app)/layout.tsx` `<main>` no longer pads/centers â€”
  every screen now renders its own **full-bleed white header strip**
  (`border-b border-line bg-surface`) above the #F5F5FA canvas and owns
  its `max-w-md px-4` content column (Now, Week, Plan, Settings,
  Timetable, Brief, Review; flow screens use back-chevron strips, and
  Review accepts `embedded` to skip it inside the D2 split).
- Corrupted mojibake glyphs (Ã¢â‚¬â€/Ã¢â‚¬Â¦/Ã‚Â·/Ã¢Å“â€œ families) cleaned up across
  timetable-editor, timetable-calendar, layout comment; the Settings
  live-preview's fake course code renamed to a generic label; the stray
  `???` sequences in plan-view user-facing copy fixed.

### Screens

- **R2/R8 Now**: white header strip (mono eyebrow, dynamic title =
  active plan or "Today", due pill, avatar mark, progress + "Push rest
  of today â€º" + "Plan details â€º"). R8 empty state now renders the REAL
  class timeline (dayTimeline runs with zero steps) and places the
  teaching card ("<duration> free between classes today" + "Paste a
  brief") inside the widest free gap; the static "No plans yet" card
  only appears when today has no classes. Focus card gained the
  "In progress Â· 50/10 breaks" header, elapsed/remaining meta and the
  "Need to stop early?" sub-card (F2).
- **R3/T1/D1 Week**: white header strip; grid columns are now
  **percentages of the container** (the `(358 - GUTTER)/7` pixel math is
  gone) so the grid adapts 390â†’834â†’1280 with zero overflow; the grid
  sits in a `rounded-[14px]` card from md up with the legend + "Tap to
  tick Â· Hold to move" hint inside it (visible at every breakpoint);
  tablet (mdâ€“lg) gets the 2-column bottom deck (NEXT UP hero card +
  Plan health card); desktop (â‰¥lg) gets the persistent 352px right
  inspector (NEXT UP Â· deliverable hero with Mark done / Move / Start
  session, Later today list, Plan health with earned amber overload
  notices + Add to calendar (.ics)). "Start session" persists the
  focus state and lands on Now where the countdown takes over.
- **R9 Step Sheet**: new `src/app/(app)/step-sheet.tsx` (vaul) â€”
  deliverable title, weight Â· due Â· "X of Y done" mono meta, progress
  bar, interactive step rows (done = track + strike + filled check;
  next = primary-surface + secondary border; upcoming = white + line),
  footer note; ticking writes through the owning plan's optimistic
  path. Opened by tapping a deliverable row on Plan.
- **R4 Plan**: white header strip with switcher + Edit/Rename/Delete;
  deliverable rows are tap targets that open the Step Sheet; group
  split gained a "Preview the summary" collapsible WhatsApp preview.
- **R5/R6/D2 Brief + Review**: white flow strips; /start keeps the
  D2 lg side-by-side split; ReviewEditor gains `embedded` for the
  desktop column.
- **R7 Settings**: white header strip with account subtitle; reminders
  toggle is now a Radix Switch row.
- **F4 Timetable**: white header strip with the List | Grid segmented
  toggle ON the strip; holidays toggle is a Radix Switch with preview
  chips of the next real holidays from `holidays/malaysia.ts`; all
  remaining zinc utilities swapped to tokens; border+shadow pairs
  removed.
- **D1 Sidebar**: Active plans entries are now cards with real
  "Due Fri 18 Dec Â· 40%" mono subtitles computed server-side via the
  new pure `planHeaderStats` (`src/lib/planView.ts`, 5 unit tests in
  `tests/planHeaderStats.test.ts`); nav labels Today (Now) / Week
  Canvas / Plans & Rubrics / Settings; bottom user card
  (`bg-background rounded-xl`) with avatar mark + MYT Â· UTC+8.

### Verification

- `npm run lint` â€” clean. `npm run test` â€” 29 files, 298 tests passing
  (+5 planHeaderStats). `npm run build` â€” green.
- Security grep: `service_role`/`console.*`/figma URLs in src: 0.
- Visual: Playwright screenshots at 390 / 834 / 1280 of /login (R1/D3),
  /dev/calendar and the new **/dev/ui** harness (renders the real
  NowView / WeekView / StepSheet with clearly-labelled sample data â€”
  same dev-preview pattern as /dev/scheduler and /dev/calendar) â€”
  zero horizontal overflow at every breakpoint; R2/R8/R9/T1/D1/D3 all
  match the Figma frames. `scripts/visual-check.mjs` re-runs the
  checks (`node scripts/visual-check.mjs` while `npm run start` serves).
- Follow-up (owner request): the FullCalendar timetable grid is now a
  **scrollable viewport with big blocks** â€” fixed 640px height (the
  timegrid body scrolls vertically), 2.8em slots (~73px/hour), 13px
  event text with 3em min-height, and a `min-w-[640px]` inner canvas so
  narrow phones scroll the 7 columns horizontally instead of squeezing
  them. Re-verified at 390 and 834: events large, both scroll
  directions contained, zero page overflow. `expandRows` dropped
  (it was compressing everything into the visible height â€” the cause
  of the "squeezed" look).
- Follow-up 2 (owner request, same treatment for the Week canvas):
  the R3 Week grid now uses **44px/hour** (was 30) with 10â€“11px block
  text and 18px min block height; the day columns sit in a
  `min-w-[640px]` horizontally scrollable canvas (phone shows ~3.5â€“4
  wide days + swipe, tablet/desktop fit all 7), and the mono hour
  gutter is a FIXED left column that stays put while the columns
  scroll. Tap-to-tick / hold-to-move interactions and the
  percentage-based column math are unchanged. Re-verified at 390 /
  834 / 1280 via scripts/visual-check.mjs: big blocks, contained
  scrolling, zero page overflow. Gates: lint clean, 298/298 tests,
  build green.
- Follow-up 3 (owner request): **Grid-mode subject copy**. The Grid
  class editor gains (1) an **"Also add to (same times)"** day-chip
  group â€” copies the subject at the same start/end to every selected
  day; every copy is validated with the SAME `classIssues` rule before
  anything saves (all-or-nothing: a conflicting day shows
  `"Tue: Overlaps â€¦"` per-day errors and nothing is written, no
  partials); and (2) a **Duplicate** button in edit mode â€” opens a NEW
  prefilled draft ("Add another time") for a second slot of the same
  subject. New pure `repeatClassToDays` in `lib/timetableCalendar.ts`
  (+4 tests). The list editor's existing "Copy <day> to other days"
  stays as the whole-day copy. Also: /dev/calendar now HOLDS state
  (onChange was a no-op â€” saves never showed on the preview grid),
  and `scripts/copy-check.mjs` smoke-tests both paths (conflict
  rejection + happy-path Fri copy renders). Gates: lint clean,
  304/304 tests, build green.
- Follow-up 4 (owner report: home page overflow on all devices):
  ROOT CAUSE â€” the event-driven feed's `grid-cols-[50px_1fr]` rows give
  the `1fr` track a MIN-CONTENT floor, so an unbreakable `truncate`
  title (nowrap) with a real long class name ("Entrepreneurship and
  Business Planning (Section 4)") forced the column past the viewport
  at 390px (reproduced: block rect right edge 498px). Fixed with the
  canonical `minmax(0,1fr)` on all three Now feed rows + the Week
  canvas day row, and `min-w-0 flex-1` on the class-block, busy-block
  and "Up next today" titles so `truncate` can actually shrink.
  Verified with LONG-name sample data via the new
  `scripts/diag-now.mjs` (screenshots + per-element overflow probe):
  scrollWidth == innerWidth at 390 / 834 / 1280, titles truncate
  cleanly. Gates: lint clean, 307/307 tests, build green.
- Follow-up 5 (owner report): tick circles were inconsistent on the
  Now feed â€” done cards showed the check on the LEFT while planned
  (unchecked) sessions showed the empty circle on the RIGHT. The
  planned-session card now mirrors the done card's anatomy: circle on
  the left, title + mono meta after it (consistent with the R9 Step
  Sheet rows, which already put both states on the left). Verified in
  the diag screenshots at 390. Gates: lint clean, 307/307 tests,
  build green.
- Follow-up 6 (owner request): **Appearance + Avatar features
  removed**. Deleted `lib/appearance.ts`, `appearance-provider.tsx`,
  `avatar.tsx` and their 13 tests; `TimetableData.appearance`
  (color + avatar) removed from the schema â€” Zod strips the unknown key,
  so every stored row and old backup still parses (the key is dropped
  on the next save). UI: the Settings Appearance card (color swatches,
  Your mark, avatar tiles, skin tones, glasses, live preview) is gone;
  the Now header avatar and the tablet-rail avatar are removed (rail
  gained a Settings shortcut); the desktop sidebar's user card now
  shows a simple initials mark + name + MYT. Tokens are static navy in
  `globals.css`. Gates: lint clean, 28 files / 294 tests, build green.
- Follow-up 7 (owner request): **AI-read feedback**. New shared
  `ai-reading-card.tsx` â€” a staged progress card shown while an AI read
  is in flight: spinner + title, live elapsed-seconds counter (mono,
  tabular), four pacing steps ("Sending your brief" â†’ "Finding
  deliverables, due dates & marks" â†’ "Breaking the work into steps" â†’
  "Preparing your review") that advance at 5s/15s/30s, and the
  privacy/timing note. The API is one POST, so the steps are honest
  pacing guidance, not server progress. Wired into BOTH AI touchpoints:
  the start form's "Read my brief" (replaces the old "can take up to a
  minute" line; textarea/date/links disabled while reading) and the
  review screen's second-brief merge. Success now also fires a sonner
  toast ("Brief read â€” check what we found") before navigating to
  Review. Reduced motion: spinner/pulse go static. Preview mode "AI
  reading card" added to /dev/ui (`scripts/reading-check.mjs`
  screenshots it). Gates: lint clean, 294/294 tests, build green.
- Follow-up 8 (owner request: content too narrow on laptops): every
  screen now widens progressively instead of clamping at mobile/tablet
  widths â€” Now `max-w-2xl â†’ lg:max-w-4xl`; Plan header/content and all
  early-return states `max-w-md/max-w-2xl â†’ lg:max-w-4xl`; Settings
  `max-w-2xl â†’ lg:max-w-4xl` with the card stack becoming a **two-
  column grid on lg** (notice + trial cards span the full row);
  Timetable editor `max-w-3xl â†’ lg:max-w-4xl`; Review `max-w-2xl â†’
  lg:max-w-4xl` (both standalone and embedded); Start form
  `max-w-md â†’ md:max-w-2xl` until the D2 split takes over; the loading
  skeleton got a matching centered container. Mobile (390) and tablet
  (834) layouts are unchanged â€” the widening starts at lg only. Week
  already had its full-width workspace + inspector. Verified via
  `scripts/diag-now.mjs` (mode labels updated to match the owner's
  3-plan harness): zero overflow at 390/834/1280, Now fills 896px at
  1280 with full class names un-truncated. Gates: lint clean,
  300/300 tests, build green.
- Follow-up 9 (owner report: still a lot of empty space on computer view):
      every content column now widens progressively at every breakpoint
      instead of clamping at `lg:max-w-4xl`. The ladder is `max-w-md ->
      md:max-w-2xl -> lg:max-w-4xl (896px) -> xl:max-w-5xl (1024px) ->
      2xl:max-w-6xl (1152px)` across Now, Plan, Settings, Review,
      Timetable (header + body) and the loading skeleton; the D2 Brief/
      Review split and the Week canvas stay full-bleed workspaces by
      design. Beyond widening, the extra width is filled with content:
      Plan becomes a **two-column dashboard at xl** (progress tracking
      card + overload banner left; rubric alignment, needs-a-date,
      overdue note and the action buttons right; the delete alert spans
      the full row), and Settings goes **three-column at 2xl** (notice/
      trial cards span the full row). Mobile (390) and tablet (834) are
      untouched. Verified with the new `scripts/responsive-check.mjs`
      (screenshots + overflow probe of /dev/ui Now and Week at 390/640/
      834/1024/1280/1536/1920): zero horizontal overflow at every width,
      the Now column measures 390/672/896/1024/1152/1152 px across the
      ladder. Gates: lint clean, 300/300 tests, build green.
- Note: the real authenticated screens still need the pending owner
  manual step (Supabase â†’ enable Anonymous sign-ins; signup returns
  422) â€” /dev/ui covers them meanwhile.

## Library adoption (2026-12-07): FullCalendar for the timetable Grid skin


- **Decision (ADOPT)**: `@fullcalendar/react` 6.1.22 + timegrid +
  interaction + core (consistent majors; v7 timegrid not yet published).
  Evaluation: React 19 peer âœ“; MIT select/drag/resize free; Schedule-X
  rejected (drag-and-drop is premium-only); react-schedule-selector
  rejected (stale, styled-components dependency).
- **The Week and Now canvases stay hand-rolled**: their Figma designs
  (multi-plan tinted/outlined blocks, now-line, dashed free gaps, filter
  pills) are custom; the scheduler logic is pure + tested; a library
  would only add bundle weight and theming fights there.
- **What FullCalendar replaced**: the hand-rolled drag-to-draw editor
  grid (~650 lines) â€” drag-to-create, drag-to-move, resize and
  click-to-edit are now library interactions. The weekly-template model
  maps to FullCalendar events anchored to the current week via pure
  converters (lib/timetableCalendar.ts, tested); every change maps back
  to the weekday + HH:MM template.
- Validation unchanged: classIssues still gates every create/drop/resize
  with revert-on-conflict.
- FullCalendar is themed to the locked palette via scoped CSS variables
  in globals.css (fc-*: grid/track borders, class-block event colors,
  muted gutter labels, no today-highlight â€” the timetable is a template).
  Density tuned to Google-Calendar breathing room: 2.2em slots
  (~57px/hour), 12px padded events with 8px radius, 11px day headers.
  Dev preview route `/dev/calendar` added (sample classes, no auth) â€”
  same pattern as /dev/scheduler â€” for visual checks of the grid skin.
  Note: verifying the real /timetable needs anonymous sign-ins enabled
  in Supabase (422 on signup â€” the owner manual step from Phase 2 is
  still pending).
- Note: the CSS sign-in loop throttles natively in hidden tabs; the
  focus timer counts wall-clock time during pauses by design.

## Final verification gate (2026-12-07)

- `npm run lint` â€” 0 errors, 0 warnings.
- `npm run test` â€” 27 files, 286 tests, all passing.
- `npm run build` â€” clean production build, 0 TypeScript errors.
- Security grep â€” `service_role`/`SERVICE_ROLE`/`serviceRoleKey`: 0
  matches; `console.log/warn/error/info`: 0 matches in src (no brief or
  PDF content logged); AI provider: OpenRouter only (src/lib/ai/
  providers.ts); no env values printed anywhere.
- PROGRESS.md updated with all stages and decisions.

## Performance pass (2026-12-07): server-fetched initial data

- **Symptom:** page changes felt slow/unresponsive after Phase 3. Cause:
  every screen had become a client component fetching in a `useEffect`
  waterfall AFTER hydration â€” navigate â†’ skeleton â†’ hydrate â†’ (getUser)
  â†’ listPlans â†’ loadPlan â†’ render â€” 3-4 sequential round trips per
  navigation.
- **Fix (same pattern the timetable page already used):** the initial
  data now loads on the SERVER, in the page components, and is passed to
  the client views as props:
  - Now (`page.tsx` â†’ new `now-view.tsx`), Week (`week/page.tsx` +
    `week-view.tsx`), Plan (`plan/page.tsx` + `plan-view.tsx`),
    Settings (`page.tsx` + `settings-view.tsx`: account kind + avatar).
    `?id=` handled server-side via the awaited `searchParams` promise.
    Data arrives with the HTML: no skeleton flash, no waterfall.
  - The (app) layout now server-fetches the appearance color and passes
    it to the provider (`initialColor`): no client fetch, no
    default-palette flash. (Layouts persist across navigations, so this
    runs on full loads only â€” not per tab switch.)
  - Client views keep ONLY client-side concerns: the Malaysia clock
    (+30s now-line refresh), interactions, and (plan) the management
    reload path (rename/delete still reload client-side).
- **Optimistic mutations:** the Now hero tick and the Week canvas
  tick/move/re-plan now apply locally FIRST and persist after, reverting
  with an error notice on failure â€” the canvas responds instantly.
- **Unchanged on purpose (phase-1 rules):** the layout still verifies
  with `getUser()` (the security boundary; it does not re-run per
  navigation since layouts persist); no client router cache / staleTimes
  (every page renders fresh).
- Reminder for judging speed: `next dev` is slower than production;
  compare with `npm run build && npm run start`.
- Verification: lint clean, 251/251 tests, build green.

## Phase 2 status

- [x] **F4: PDF brief upload** â€” DONE (code), accepted by owner, deployed.
- [x] **F1: One-off busy blocks UI** â€” DONE (code), accepted by owner,
      deployed.
- [x] **F2: Calendar export (.ics)** â€” DONE (code), accepted by owner,
      deployed.
- [x] **F3: "What you're marked on" panel** â€” DONE (code), accepted by
      owner, deployed.
- [x] **F6: Anonymous try-first sign-in** â€” DONE (code), awaiting owner
      acceptance. **Owner manual step: enable anonymous sign-ins**
      (Supabase â†’ Authentication â†’ Sign In / Providers â†’ Anonymous â†’
      Enable, then Save).
- [x] **F7: Mandatory breaks + preferred time of day** â€” DONE (code),
      awaiting owner acceptance. **Decision (owner, 2026-12-03): the two
      settings live on `TimetableData`** (not PlanData.settings as the
      handover's wording suggested) â€” they are study-habit settings, the
      timetable editor's "Study hours" section is their UI, and re-plans
      pick them up automatically.
- [x] **F5: Second brief in the same plan** â€” DONE (code), awaiting owner
      acceptance. Review-level merge as approved.
- [x] **G: Plan management gaps** â€” DONE (code), awaiting owner acceptance.
      Three real holes found in a post-phase-2 review, all fixed:
      1. **Delete a single plan** (only "Delete my data" existed; the
         20-plan cap made this urgent) â€” Delete button with inline confirm
         on /plan; deleting the last plan shows a friendly empty state
         with a "Make my plan" CTA.
      2. **Rename a saved plan** â€” inline rename on /plan.
      3. **Unconfirmed (needsDate) deliverables in SAVED plans were stuck**
         â€” /review only ever loaded the *pending* plan, so the Plan
         screen's "confirm dates on the review screen" instruction led
         nowhere. Fixed: `/review?id=<planId>` loads a saved plan into the
         editor; saving runs "Save & re-schedule" which updates the SAME
         row (title + document, no schema change) and re-schedules with
         done sessions kept. The Plan screen's management row (Edit /
         Rename / Delete) and the needsDate panel now link there.
- [x] **F8: Drag-to-draw timetable grid** â€” DONE (code), awaiting owner
      acceptance.
- [x] **F9: Reminders (real push)** â€” DONE (code), awaiting owner
      acceptance. **Owner decision (2026-12-03): scope 1 â€” real push**;
      the phase-1 "no service worker" rule is lifted FOR THIS FEATURE
      ONLY (no caching, no offline). See the owner manual steps below.
- [ ] **F5: Second brief in the same plan** â€” OWNER APPROVED the
      Review-level merge design (2026-12-03): "Add another brief" on Review
      re-runs the AI read and merges NEW deliverables/steps into the
      current draft (new ids, steps appended, warnings/rubric
      concatenated, `source: "ai"`); user dedupes manually; never
      auto-merge by name; one document per plan. Not built yet.
- [ ] F6, F7, F5, F8, F9 â€” not started. F9 needs a scope decision
      (in-app banner vs real push) before any work.

## Decisions made (Plan management, G)

- `planRepo` gained `updatePlanRow` (title and/or document in one update)
  and `deletePlan` (RLS scopes the delete to the owner; timetable and
  other plans untouched). No schema change; pure storage glue â†’ no new
  unit tests (existing suites unchanged).
- Review editor loads by priority: `?id=` saved plan â†’ sessionStorage
  pending plan â†’ blank manual. In edit mode the save button becomes
  "Save & re-schedule": one `updatePlanRow` writes title + document to
  the SAME row, the scheduler keeps done sessions (existing re-plan
  behaviour), and the user lands back on /plan?id=<same id>. The pending
  sessionStorage plan is untouched in edit mode.
- Plan screen: header gained Edit plan / Rename / Delete (inline confirm
  with "your timetable and other plans are kept" copy). The load effect
  was extracted into a `load` callback so delete can reload without a
  navigation; deleting the last plan sets an explicit empty state
  ("No plans yet" + CTA) instead of the old forever-"Loadingâ€¦" render.
- The needsDate panel now says "Open the plan editor to set and confirm
  their dates, then re-schedule" with an Edit plan button.
- Note: re-scheduling after an edit re-places not-done sessions from the
  current time â€” the same semantics as "Re-plan from now", by design.

## Decisions made (navigation performance, 2026-12-03)

- Symptom: page-to-page navigation felt delayed. Causes found: (1) no
  `loading.tsx` anywhere â€” taps looked frozen until the whole server
  render (auth + data loads) finished; (2) Next skips prefetching dynamic
  pages without a loading boundary, so every click started from zero;
  (3) TWO serial Auth-server round trips per navigation â€” proxy.ts
  `getUser()` + layout `getUser()`; (4) the Plan screen fetched plans,
  then the plan, then the timetable strictly serially.
- Fixes, security unchanged: `src/app/(app)/loading.tsx` (instant
  skeleton + enables Next's partial prefetch of the app shell);
  proxy.ts switched to `auth.getClaims()` â€” verifies the JWT signature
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
  plan on click â€” no caching, no offline, the PWA rules otherwise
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
- **Crypto from scratch** (no `web-push` npm â€” it needs Node crypto):
  `src/lib/push/vapid.ts` (RFC 8292 ES256 JWT via WebCrypto) and
  `src/lib/push/encryption.ts` (RFC 8291 aes128gcm). Verified by a
  CLIENT-side decrypt round-trip in `tests/pushCrypto.test.ts` â€” the
  test decrypts with the browser's keys, proving real interop shape.
- **One push per session start:** the cron fires at :00/:15/:30/:45 and
  pushes sessions whose start is in `[now, now+15)` Malaysian time â€” a
  session starting at HH:MM is reminded exactly at HH:MM. Missed windows
  (downtime) do NOT catch up; done sessions never push; the window logic
  (`isDueSoon`) and payload building (`buildPushes`) are pure and tested.
- Dead subscriptions (404/410) are removed via the guarded RPC. Payload:
  title "Time to study: <step>", body "<plan> Â· 2:00 pmâ€“4:00 pm today",
  url /plan?id=â€¦, tag "<planId>-<sessionId>". Nothing is logged.
- **VAPID public key reaches the browser** via the authenticated
  /api/push/key route â€” it is a public identifier by spec, not a secret;
  the private key, VAPID_SUBJECT and CRON_SECRET are server-only secrets
  on both platforms. `.env.example` documents the four names.
- Settings gained "Session reminders" (state: unknown/on/off/denied/
  unsupported; iOS requires home-screen install). Subscribe/unsubscribe
  flows go through authenticated `/api/push/key` + `/api/push/subscribe`
  (POST upsert, DELETE) â€” `push_subscriptions` RLS scopes every row to
  its owner; the cron route uses no session, only the cron secret.
- Tests: +19 (window logic, payload building/dedupe, VAPID JWT
  verification, RFC 8291 client-side decrypt round-trip). 219 total.

## Decisions made (Phase 2, F8)

- New component `src/app/(app)/timetable/timetable-grid.tsx` + pure
  geometry module `src/lib/timetableGrid.ts` (+ `tests/timetableGrid.test.ts`):
  week grid Monâ€“Sun, rows 08:00â€“22:00 in 30-minute slots (28 rows, 16 px
  each, â‰ˆ450 px tall â€” fits a phone screen vertically, no horizontal
  scrolling at 390 px).
- The grid is an INPUT METHOD only: it edits the same
  `TimetableData.classes` array through the same `update({ classes })`
  path (which flips `skipped`), and all validation is the existing
  `classIssues` â€” overlaps are rejected with the exact same messages as
  the list editor. The stored shape did not change at all.
- Gestures: drag on empty space creates a class (opens the name form,
  30-minute snap via `dragRange`); dragging a block's top/bottom edge
  resizes it live (invalid result snaps back and shows the same overlap
  message); tapping a block opens the name form (Update/Delete/Cancel).
  Pointer events with pointer capture; `touch-action: none` so mobile
  drags work; a just-resized flag stops the release click from opening
  the form.
- Geometry helpers are pure and unit tested: `slotToHhmm` (row â†’ slot
  start), `hhmmToSlot` (snaps down), `classRows` (span; a 22:00 end maps
  one row past the last slot â€” a bug my own test caught twice before the
  code was right), `dragRange` (direction/rounding/clamping).
- Grid / List toggle at the top of the timetable screen
  (`aria-pressed`); the LIST editor stays the DEFAULT and the accessible
  fallback per the spec (grid is pointer-only input). Both skins edit the
  same local state; Save/Study hours/days-off sections are shared.
- Known tradeoffs, noted for the owner: class-name text is truncated at
  390 px (7 narrow columns â€” tap the block to see/edit the full name);
  30-minute blocks are 16 px tall, so fine-grained edits are easier in
  the list editor; the grid needs JavaScript/pointer support, which is
  exactly why the list editor remains.

## Decisions made (Phase 2, F5)

- Review-level merge exactly as the owner approved: on Review, "+ Add
  another brief" opens a textarea; "Read and add it" POSTs to the existing
  `/api/plan` route (same auth, Zod validation, daily limit â€” a second read
  counts against the limit) and merges client-side.
- Pure module `src/lib/ai/merge.ts` + tests (`tests/mergePlan.test.ts`):
  deliverables/rubric/warnings APPENDED with no name matching and no
  dedupe; steps appended and renumbered `order` 1..n; incoming steps keep
  their references to the incoming deliverables; `source` becomes "ai";
  `settings` and the current `model` are kept (model falls back to the
  incoming read's when the current plan had none); format requirements
  take the first stated value per field and concatenate the free-text
  `other` lines with " â€” ". `mergeSummary` counts what was added for the
  confirmation note.
- The plan stays ONE document per plan row (no schema change). Manual
  dedupe uses the existing Delete buttons on Review deliverables/steps.
- Title is NOT auto-changed when merging â€” the user edits it on Review
  (it already covers the combined work).
- Error handling mirrors Start: friendly limit/invalid/ai_failed/network
  messages, 401 â†’ /login. The second brief is never stored or logged.
- UI note after a successful merge: "Check for duplicates and delete what
  you don't need â€” nothing was merged by name."

## Decisions made (Phase 2, F7)

- Storage decision recorded above (owner chose TimetableData). Schema:
  `breakMinutes: 0|10|15|30` with `.default(0)` and
  `preferredTime: "morning"|"evening"|null` with `.default(null)` â€”
  `.default()` keeps every OLD stored timetable row and old backup valid
  (missing = old behaviour). TypeScript's `TimetableData` now requires the
  fields, and the literal sites (helpers, defaults, dev presets) were
  updated; `Partial<TimetableData>` rejects invalid values at compile time.
- Breaks (`layout.ts`): after each placed session the block cursor advances
  by `breakMinutes` before the next session in that block. A break never
  crosses a free block â€” when it does not fit, the block is exhausted and
  the next block starts fresh (its start still snaps up to the 15-minute
  grid). Capacity/allocation math (Phase 1) unchanged per spec, so breaks
  can turn into leftover/unscheduled hours; that shows up as
  `unscheduled_hours` on the Plan screen.
- Preferred time (`freeTime.ts`): `freeBlocksForDay` returns chronological
  blocks (morning-first â€” the existing default) or, for "evening",
  reversed so later blocks fill first. `layoutDay` consumes them in order,
  so placement follows the preference; ordering lives in freeTime, not
  layout, so both layers stay testable.
- `effectiveTimetable` now carries `breakMinutes` and `preferredTime`
  (with fallbacks for null/skipped timetables); `schedule()` passes
  `et.breakMinutes` into `layoutDay`. `move.ts` is unchanged (a moved
  session snaps to the next free slot; breaks are a full-layout concern).
- UI: "Study hours" section gained a break select (No breaks / 10 / 15 /
  30) and a three-button preferred-time segmented control (No preference /
  Mornings / Evenings, `aria-pressed`, â‰¥44 px targets).
- Dev lab: all six presets carry the new fields explicitly, and a new
  preset "G: breaks + evenings" demos 15-minute breaks + evening-first
  placement.
- Tests (+13 in `tests/f7Settings.test.ts`): old-row defaults, invalid
  break values rejected, each allowed value accepted; layout break
  behaviour (advance, cross-edge drop, cross-piece gaps, leftover growth,
  0 = back-to-back); free-time ordering (default/evening/morning) and
  effectiveTimetable carry-through. Two test drafts were wrong before the
  code was â€” grid snapping (620 â†’ 10:30) and a missing per-block `stepId`
  on sessions; the implementation was correct.

## Decisions made (Phase 2, F6)

- Login screen gained "Try without an account" (`signInAnonymously()`),
  below "Continue with Google". On success the routing mirrors the OAuth
  callback exactly (no timetable row â†’ /timetable; has one â†’ /), so a
  returning trial user lands in the right place. Loading state is now per
  button (`loadingKind`), both disabled while either flow runs.
- Copy states the important part: the trial has its own account, and
  linking Google later KEEPS everything (same auth.uid â†’ same RLS-scoped
  rows).
- Settings gained a "You're on a trial" section (teal, only rendered when
  `user.is_anonymous`): "Link your Google account" runs
  `linkIdentity({ provider: "google" })` with redirectTo `/auth/callback`,
  so the existing callback handles the return (code exchange â†’ route by
  timetable state). The user id never changes, so plans/timetable/ai_usage
  all survive the link.
- Known limitation, flagged to the owner as the handover requires: the
  daily AI limit counts per auth.uid, and an anonymous user can hit the
  limit, sign out, start a NEW anonymous session, and get a fresh limit.
  Acceptable for a free app; revisit if abuse shows up in ai_usage
  counts. (Sign-in-anonymous rate limiting can be enabled in Supabase if
  it ever becomes a problem.)
- No new pure logic â†’ no new tests; existing suites untouched.
- OWNER MANUAL STEP: Supabase â†’ Authentication â†’ Sign In / Providers â†’
  Anonymous â†’ Enable + Save (the toggle-alone gotcha from phase 1 applies
  â€” click Save). Without it the trial button returns an error.
- Security note: anonymous users are real auth users â€” RLS isolates their
  data exactly like Google users'; nothing else changed.

## Decisions made (Phase 2, F3)

- Pure module `src/lib/rubricView.ts` + tests in `tests/rubricView.test.ts`:
  `rubricRows(plan)` returns one row per rubric criterion (rubric order)
  as `{ criterion, weightPercent, plannedHours, shareOfHours }` plus one
  extra boolean field `flagged` (documented extension of the handover's
  output shape â€” the flag rule is business logic and belongs in the pure
  module, not the component).
- Matching: steps' `linked_criterion` matches a rubric criterion exactly
  after trimming; blank rubric criteria are skipped; steps with a
  null/blank/unknown criterion accumulate into a trailing "Unlinked" row
  (omitted when zero hours). `shareOfHours` = criterion hours / ALL
  planned step hours Ã— 100 (0 when nothing is planned).
- Flag rule: `weightPercent >= 20 && shareOfHours < 10` (zero linked
  hours is the share = 0 case) â€” exactly the handover's "gentle flag".
  Boundary tests pin 20% weight / 10% share.
- Panel: collapsed `<details>` on the Plan screen between the per-
  deliverable progress bars and Overdue, shown only when the plan has a
  rubric. Rows show "N% of marks Â· X h planned (Y% of hours)"; flagged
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
  the module must stay pure â€” the repo convention is that "now" is always
  an input) and `planTitle` (the title lives in the plans table row, not
  in the PlanData document).
- Timezone: inline VTIMEZONE (`TZID:Asia/Kuala_Lumpur`, fixed
  TZOFFSETFROM/TO +0800 â€” Malaysia has no DST) and
  `DTSTART;TZID=Asia/Kuala_Lumpur:` / `DTEND;...` on every event. Chosen
  over bare UTC offsets for maximum compatibility (Google/Apple/Outlook
  all honor a VTIMEZONE).
- Done sessions are EXCLUDED from the export (decided and noted per the
  spec's open point): the calendar should show the work still ahead.
- DESCRIPTION = "deliverable name â€” plan title" (plan title only when the
  step has no deliverable). UID = `<planId>-<sessionId>@plandulu`.
- ICS correctness is unit tested: CRLF endings + final CRLF, 75-octet
  folding where continuation lines count their leading space (fold limit
  74 after the first line â€” caught by a test), UTF-8 multi-byte folding
  (emoji never split on surrogate boundaries), escaping of
  `\` `;` `,` and newlines.
- Button "Add to calendar (.ics)" on the Plan screen under "Re-plan from
  now" (secondary style, h-12). File name: `plandulu-<slug of title>.ics`.
- No AI, no new data, no scheduler changes.

## Decisions made (Phase 2, F1)

- Pure logic added to `timetableValidation.ts`: `busyIssues` (date valid
  YMD, both times empty = all day, or both times set with end after start;
  note â‰¤ 200 â€” an empty-string time from the form means "not filled in"),
  `addDayOff` (dedupe + sort), `dayOffIssues` (valid + not already a day
  off), `sortBusy` (by date, then start, all-day first; non-mutating).
  `validateTimetable` now also validates `busy[]` and `daysOff[]`, so bad
  data can never be saved.
- No scheduler changes: `freeTime.ts` already subtracted busy blocks and
  days off (verified by the phase-1 tests). Overlapping busy blocks are
  allowed (they only reduce free time further); the spec's validation list
  is exactly date-validity and end-after-start.
- UI: new "Days off & one-off blocks" section in the timetable editor,
  after Study hours â€” days-off date + Add + Remove list; one-off block
  add/edit/delete form (date, optional start/end, note â‰¤ 200) matching the
  class editor's patterns (Edit loads the form, Delete filters, crypto
  UUIDs). Edits stay local until "Save timetable", which runs the extended
  validation; RLS + per-user storage unchanged.
- Display: blocks show `formatYMD(date)` ("Fri 18 Dec") and either
  "2:00 pm â€“ 5:00 pm" or "All day". Noteless blocks display as "Busy".

## Decisions made (Phase 2, F4)

- `pdfjs-dist` 6.5.438 extracts text **entirely in the browser**: the File
  is read client-side and the text lands in the existing textarea (with
  the existing 200â€“12,000 validation). The PDF is never uploaded, stored
  or logged â€” no server route, no storage, matching the hard rule.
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
  bundle impact verified: 1840 â†’ **2001 KiB gzip** (limit 3 MiB).
- New pure module `src/lib/pdf/text.ts` (`itemsToText`, `visibleLength`,
  `looksScanned`, `SCANNED_THRESHOLD = 40`) with tests in
  `tests/pdfText.test.ts`. The browser-only wrapper is
  `src/lib/pdf/extract.ts` (`extractPdfText`, `PdfExtractError` with
  kinds `too_large` (10 MB cap) / `invalid` / `scanned`,
  `pdfErrorMessage`).
- Runs are concatenated directly (briefs written in Word/Google Docs carry
  their spaces inside text runs) with line breaks at pdf.js `hasEOL`;
  trailing whitespace is trimmed per line, blank lines kept. Extraction
  quality is good-but-not-perfect by design â€” the user checks/fixes the
  text in the textarea before "Make my plan".
- Scanned/image-only PDFs (extraction under 40 visible chars) are refused
  with "This PDF looks scanned â€” copy the text in manually." Corrupt /
  password-protected / non-PDF files get the generic "could not be read
  as a PDF" message. Files over 10 MB are refused to protect phone memory.
- Extracted text longer than 12,000 chars is cut at 12,000 with an amber
  note telling the user to check it. The textarea still enforces its own
  maxLength.
- `public/pdf.worker.min.mjs` is minified, so it is ignored by ESLint
  (`eslint.config.mjs` globalIgnores).
- pdfjs-dist v6 note: `destroy()` is on the loading task
  (`getDocument(...)` result), not the document proxy, and `TextItem` is
  not exported from the package root â€” use a structural `"str" in item`
  check.
- Node-only caveat (does not affect the app): the modern `pdf.mjs` build
  crashes under Node; the browser build is what ships. Smoke-tested
  extraction against a hand-built text PDF via the legacy build â€”
  correct lines, correct scanned-length math.

## Stage checklist

- [x] **Stage 1: Foundation** â€” DONE, accepted by owner.
- [x] **Stage 2: Scheduler** â€” DONE, accepted by owner.
- [x] **Stage 3: Timetable** â€” DONE, accepted by owner.
- [ ] **Stage 4: AI + Start + Review** â€” DONE (code), awaiting owner
  acceptance.
- [ ] **Stage 5: Plan** â€” DONE (code), awaiting owner acceptance.
- [ ] **Stage 6: Backup, polish, security** â€” DONE (code), waiting for owner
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
  checks the day's capacity (min(maxHours, usable) â‰¥ other sessions' hours
  + this session).
- /dev/scheduler returns 404 in production (NODE_ENV gate) and is excluded
  from the nav; presets cover the handover's examples Aâ€“D plus a skipped
  timetable and a re-plan scenario.
- Bug found by tests and fixed: layout placed only one session per free
  block; now a piece keeps filling the same block (sessions â‰¤ 2h each)
  before moving to the next block.

## Decisions made (Stage 3)

- Post-login routing (handover section 5): the OAuth callback exchanges the
  code, then loads the timetable row â€” no row yet (first-time user) â†’
  /timetable; has a row â†’ "/" for now (the /start target arrives in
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
- daysOff / busy remain data-only fields for later stages â€” no UI for them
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
- Zod 4 note: lenient optional fields use `.nullish().transform(...)` â€”
  `z.union([..., z.undefined()]).transform()` marks keys required.
  Numeric-string coercion for order/est_hours/weight_percent, numeric
  word_count â†’ string, missing nullable fields â†’ null, missing booleans â†’
  false, missing arrays â†’ empty. Dates/times stay strict.
- Review's "Looks good, schedule it" runs the scheduler client-side and
  shows a PREVIEW (sessions, overload, needsDate). Saving the plans row and
  the Plan screen are Stage 5 â€” the button will be rewired then.
- The pending plan travels Start â†’ Review via sessionStorage ("pending-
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
- Plan URL: /plan shows the most recently updated plan; /plan?id=â€¦ selects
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
  at this scale â€” re-import or use the exported backup to recover).
- "Delete my data" deletes plans + timetables only; ai_usage is untouched
  (no delete policy exists), and the copy says "Usage counters are kept."
- Security headers: nosniff, Referrer-Policy, X-Frame-Options DENY,
  Permissions-Policy, HSTS. A strict CSP is intentionally NOT set (Next.js
  nonce plumbing is easy to break; noted as a possible enhancement).
- Nav gained Settings; header wraps at 390 px.

## Security checklist (handover section 10) â€” verified status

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
- [ ] OWNER: two-account test â€” sign in as account A, create a plan and
      timetable; sign in as account B (e.g. coursemate) and confirm B sees
      only their own (empty) data, and cannot open A's plan by URL
      (/plan?id=<A's plan id> shows B's plans instead â€” the plan is not
      loaded for another user).

## Decisions made (Cloudflare migration, 2026-12-03)

- The owner chose Cloudflare Workers over the handover's Vercel plan (free
  forever, no spin-down, good KL latency). The code is plain Next.js â€”
  nothing host-specific had to change.
- Setup follows the official @opennextjs/cloudflare guide: wrangler.jsonc
  (nodejs_compat + global_fetch_strictly_public, ASSETS binding),
  open-next.config.ts (no R2 cache â€” the app is fully dynamic),
  .dev.vars (git-ignored), public/_headers for static caching, preview/
  deploy/upload/cf-typegen scripts, initOpenNextCloudflareForDev() in
  next.config.ts.
- VERIFIED locally on Windows: the OpenNext build works, `wrangler deploy
  --dry-run` reports **8720 KiB raw / 1840 KiB gzip** â€” under the 3 MiB
  free-plan Worker limit. `src/proxy.ts` bundles (adapter supports it
  experimentally since 1.20.3 â€” watch for issues).
- Deploys go through **Workers Builds** (Cloudflare builds the GitHub repo
  on Linux on every push), which sidesteps OpenNext's Windows caveats.
  `npm run deploy` also works from a wrangler-authenticated machine.
- Env vars: NEXT_PUBLIC_* are build-time (Build variables in Workers
  Builds settings); OPENROUTER_* / AI_DAILY_LIMIT_PER_USER are runtime
  variables/secrets on the Worker. The 55 s AI route is fine â€” Workers
  limits CPU time, not wall-clock; `maxDuration` is simply ignored.
- npm audit shows 7 moderate advisories, all inside the dev-only
  wrangler/miniflare toolchain â€” nothing ships to production.

## Final deployment checklist (handover section 12, Cloudflare version)

- [x] GitHub repo pushed: https://github.com/miiidev/plandulu
- [x] Cloudflare Workers Builds connected (build command
      `npx opennextjs-cloudflare build`, deploy `npx wrangler deploy`).
- [x] Runtime vars live in wrangler.jsonc (non-secret); deployed and bound.
- [x] **DEPLOYED 2026-12-02: https://plandulu.ahmad-syahmi3211.workers.dev**
- [ ] Owner: verify OPENROUTER_API_KEY is set as a Secret on the Worker
      (Settings â†’ Variables and Secrets) â€” it is the only env var that does
      NOT live in the repo.
- [ ] Owner: verify the two NEXT_PUBLIC_* Build variables are set (Build
      settings) â€” if they were added after a build, retrigger a build.
- [ ] Supabase â†’ Authentication â†’ URL Configuration: Site URL = the
      workers.dev URL; Redirect URLs: keep `http://localhost:3000/**` and
      add `https://plandulu.ahmad-syahmi3211.workers.dev/**`.
- [ ] Sign in on a real phone; add to home screen (Android + iOS).
- [ ] Confirm sessions survive page reloads (the experimental proxy works
      in production).
- [ ] Section 2 "definition of done" walkthrough on the phone.

## Decisions made (Stage 1)

- **Next.js 16.4.6** was installed, so the session-refresh file is
  `src/proxy.ts` (Next 16 renamed `middleware.ts` â†’ `proxy.ts`; the function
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
  "publishable key" â€” it is the same value, the anon key).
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
  policies, triggers, grants verified via the Supabase MCP) â€” PostgREST
  was serving from a stale schema cache. Fixed with
  `NOTIFY pgrst, 'reload schema'` (run via MCP execute_sql).
- (2026-12-02) The Supabase MCP in opencode was pointed at an OLD project
  (wpbknrubjxbdtucigapu, unreachable DB) while the app uses a different
  project. Fixed by updating project_ref in
  ~/.config/opencode/opencode.json (backup: opencode.json.bak-before-
  project-switch) and re-authenticating via /mcps.

- (Stage 1) "Unsupported provider: provider is not enabled" on sign-in:
  the Google provider toggle in Supabase (Authentication â†’ Sign In /
  Providers) must be enabled AND the credentials saved â€” the toggle alone
  does not stick. Diagnose with
  `https://<project-ref>.supabase.co/auth/v1/authorize?provider=google`
  directly in the browser; if that still errors, it is a Supabase config
  issue, not the app.

## How to try F9 (owner) â€” reminders

One-time setup (do these in order):

1. **Generate VAPID keys** on your machine:
   `node scripts/generate-vapid-keys.mjs` â†’ prints `VAPID_PUBLIC_KEY` and
   `VAPID_PRIVATE_KEY`. Keep the values secret.
2. **Set four secrets on Cloudflare** (Workers â†’ plandulu â†’ Settings â†’
   Variables and Secrets), and the same four on Vercel:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   (`mailto:you@example.com`), `CRON_SECRET` (any long random string).
3. **Run `supabase/schema-push.sql`** in the Supabase SQL editor
   (creates `push_subscriptions` with RLS + the two guarded
   SECURITY DEFINER functions).
4. **Store the cron secret in the database** (SQL editor, same value as
   the CRON_SECRET secret â€” never commit it):
   `ALTER DATABASE postgres SET "app.cron_secret" = '<CRON_SECRET>';`
5. Redeploy happens automatically on push; the Cron Trigger
   (`*/15 * * * *`) attaches to the Worker.

Testing on your phone:

1. Make a plan with a session starting in ~15â€“30 minutes.
2. Settings â†’ **"Turn on session reminders"** â†’ allow notifications.
3. Close the app. When the session's start minute arrives (the cron runs
   every 15 minutes), a push appears: "Time to study: <step>" with the
   plan and time. Tapping it opens /plan.
4. Settings â†’ **"Turn off reminders"** â†’ no more pushes; the subscription
   row is removed.

## How to try F8 (owner)

1. `/timetable` â†’ tap **Grid** (see the feature report for the full
   walkthrough: drag-create, edge-resize, tap-to-name, Grid/List toggle).

## How to try Stage 6 (owner)

1. **Export**: sign in â†’ Settings â†’ "Export backup" â†’ a file
   `assignment-divider-backup-<today>.json` downloads. "Last backup:
   today" appears.
2. **Import**: change or delete something (e.g. delete a plan via Delete
   my data, or edit your timetable), then Settings â†’ Import backup â†’
   pick the file â†’ you see a summary ("N plans Â· timetable with X
   classes") â†’ "Replace my data" â†’ your plans and timetable are restored
   exactly. Try an invalid .json file too â€” it must be refused.
3. **Delete my data**: Settings â†’ "Delete my data" â†’ confirm â†’ plans and
   timetable gone (timetable screen empty again); usage counters are kept
   (your AI requests today still count).
4. **Backup nudge**: "Last backup: never" shows until the first export;
   after 7 days a nudge appears (localStorage â€” clearing browser data
   resets it, which is fine).
5. **Security headers**: `curl -sI https://<vercel-domain>` should show
   X-Content-Type-Options, Referrer-Policy, X-Frame-Options,
   Permissions-Policy and Strict-Transport-Security.
6. **Two-account test** (the last unchecked security item): see the
   security checklist above.
7. **Mobile**: walk the whole flow at 390 px width (Chrome dev tools or
   your phone) â€” no horizontal scrolling, all buttons â‰¥ 44 px.

## How to try Stage 5 (owner)

The full end-to-end flow (this is the Stage 5 acceptance):

1. `npm run dev` â†’ sign in â†’ make sure your timetable is set (or skipped).
2. /start â†’ paste the real 18 December brief â†’ "Make my plan".
3. Review â†’ confirm any assumed dates â†’ edit steps if needed â†’
   "Looks good, schedule it" â†’ you land on **/plan** with real time slots.
4. On /plan: tick a session off (reload â€” it stays ticked); click **Move**
   on a session (it jumps to the next free slot, or "No free time before
   the deadline"); note the progress bars, the Overdue / Today / Upcoming /
   Later groups, and the overload banner if the work does not fit.
5. "Re-plan from now": overdue sessions disappear and remaining hours are
   rescheduled from the current time.
6. Make a second plan (e.g. manual mode) â†’ the plan switcher appears in
   the header; switching plans changes what you see.
7. On your phone (Vercel): repeat the flow â€” that is the full acceptance.

## How to try Stage 4 (owner)

**One-time setup for the AI:** get an OpenRouter key at
https://openrouter.ai (sign in â†’ Keys â†’ Create key), then add to
`.env.local` (never commit it):

```
OPENROUTER_API_KEY=<your OpenRouter key, starts with sk-or- but do not paste it anywhere in the repo>
```

(Optional: `OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODEL`,
`OPENROUTER_DENY_TRAINING=true`, `AI_DAILY_LIMIT_PER_USER` â€” defaults are
in `.env.example`.) Restart `npm run dev` after editing.

1. Sign in â†’ /start â†’ paste your real 18 December brief â†’ "Make my plan".
   Wait up to a minute ("This can take up to a minute.").
2. Review: check deliverables (badge "Assumed or missing, please confirm"
   on guessed dates â€” set/confirm them), edit step titles/hours, reorder
   with â†‘/â†“, assign steps to deliverables, open Warnings and Rubric
   (unverified quotes marked), then "Looks good, schedule it" â†’ PREVIEW of
   sessions/overload (saving + the Plan screen arrive in Stage 5).
3. Manual mode: /start â†’ "Fill it in myself" â†’ add deliverables and steps
   yourself â†’ schedule preview works the same. Also what you see if the AI
   fails/limit is hit.
4. Daily limit: set `AI_DAILY_LIMIT_PER_USER=1` in `.env.local`, restart,
   make one plan, then try again â€” you should get the limit message with
   the manual option. Reset for testing: Supabase dashboard â†’ SQL editor
   â†’ `delete from ai_usage where user_id = auth.uid();` won't work in the
   SQL editor (no auth context) â€” instead
   `truncate table ai_usage;` in the dashboard (dev only).
5. AI disabled: remove OPENROUTER_API_KEY â†’ "Make my plan" â†’ friendly
   failure offering manual mode.

## How to try Stage 3 (owner)

1. `npm run dev` â†’ sign in â†’ you should land on **/timetable** (first-time
   user with no timetable row).
2. Add a couple of your real classes (name, start, end), try adding one
   that overlaps an existing one (must show "Overlaps â€¦" and refuse), try
   end-before-start (refused).
3. Try "Copy Mon to other daysâ€¦" â€” check Tue/Thu, Copy: those days now
   hold the same classes; re-check Tue tab.
4. Set your study window and max hours per day; save. You should see
   "Saved âœ“".
5. Reload the page (or sign out and in again): your timetable is still
   there. If you deployed to Vercel, sign in from another device/phone and
   confirm you see the same timetable (that is the Stage 3 acceptance).
6. Try "Skip for now": banner appears, sign out/in â†’ you land on "/" not
   /timetable (a timetable row now exists).
7. Visit /dev/scheduler and swap the timetable JSON for your real one to
   see your actual free time being used.

## How to try Stage 2 (owner)

1. `npm run dev`, then open http://localhost:3000/dev/scheduler
   (development only â€” 404 in production and on Vercel).
2. Load preset "A: normal" â†’ Run. You should see the exact sessions from
   the handover: Fri s1 08:00â€“09:00; Sat s1 08:00â€“10:00, s2 10:00â€“12:00;
   Sun s2 08:00â€“10:00, s3 10:00â€“12:00.
3. Try presets B (overload banner, 16 h short), C (sessions avoid the
   14:00â€“16:00 class), D (needsDate, null deliverable, splits), E (skipped
   timetable: 4 h weekend days), F (re-plan keeps the done session).
4. Edit any JSON field (add a class, change `now`, change `maxHoursPerDay`,
   mark sessions done) and Run again.
5. Click Move on any session: it jumps to the next free slot before the
   deadline (respecting classes, busy blocks, other sessions and the daily
   max), or shows "No free time before the deadline".

## Owner manual steps (do these to accept Stage 1)

### A. Create the Supabase project (once)
1. Go to https://supabase.com/dashboard â†’ **New project**.
2. Name it (e.g. "assignment-divider"), set a strong database password,
   choose the region closest to Malaysia (e.g. Singapore) and the free plan.
3. When the project is ready, open **Project Settings â†’ API** (or the
   **Connect** dialog). Note down:
   - **Project URL** â†’ for `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** â†’ for `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (Never use the `service_role` key.)

### B. Run the database schema (once)
1. In the Supabase dashboard open **SQL Editor â†’ New query**.
2. Paste the whole content of `supabase/schema.sql` from this repo.
3. Click **Run**. It should finish without errors.

### C. Enable Google sign-in (once)
1. In Supabase open **Authentication â†’ Sign In / Providers â†’ Google â†’ Enable**.
2. In a separate tab, go to https://console.cloud.google.com:
   - Create (or pick) a project â†’ **APIs & Services â†’ OAuth consent screen**:
     choose External, fill the app name and your email as test user contact.
     Add your own and your coursemate's Gmail addresses as **test users**.
   - **APIs & Services â†’ Credentials â†’ Create credentials â†’ OAuth client ID**:
     Application type **Web application**.
   - Authorised redirect URI (exactly):
     `https://<project-ref>.supabase.co/auth/v1/callback`
     where `<project-ref>` is the id from your Supabase project URL.
   - Copy the **Client ID** and **Client secret**.
3. Back in Supabase's Google provider panel, paste the Client ID and secret,
   then **Save**.

### D. Set the Supabase Auth URLs
In Supabase open **Authentication â†’ URL Configuration**:
- **Site URL**: `http://localhost:3000` for now (switch to the Vercel domain
  after deploying â€” see F).
- **Redirect URLs**: add both:
  - `http://localhost:3000/**`
  - `https://<your-vercel-domain>/**` (add this again after you know the
    domain in step F).

### E. Local test (optional but recommended)
1. Copy `.env.example` to `.env.local` and fill in the two Supabase values
   from step A (leave the OpenRouter values empty for now â€” they are only
   needed from Stage 4).
2. `npm run dev`, open http://localhost:3000, sign in with Google, land on
   the placeholder page, sign out.

### F. Deploy to Vercel (once)
1. Create a GitHub repository (e.g. `assignment-divider`) and push this repo:
   `git remote add origin <your-repo-url>` then `git push -u origin main`.
2. In https://vercel.com â†’ **Add New â†’ Project â†’ Import** the GitHub repo.
   Framework preset: Next.js (defaults are fine). **Deploy**.
3. After the first deploy open **Settings â†’ Environment Variables** and add:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (from A)
   - `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`,
     `OPENROUTER_FALLBACK_MODEL`, `OPENROUTER_DENY_TRAINING`,
     `AI_DAILY_LIMIT_PER_USER` (only used from Stage 4, can wait)
   **Redeploy** after adding them.
4. Copy the Vercel domain (e.g. `https://assignment-divider.vercel.app`).
5. Back in Supabase (**Authentication â†’ URL Configuration**) set:
   - **Site URL**: the Vercel domain
   - **Redirect URLs**: keep `http://localhost:3000/**` and add
     `https://<your-vercel-domain>/**`.
6. In Google Cloud, add the Vercel domain to the OAuth consent screen if
   prompted (no redirect-URI change is needed â€” Google only ever redirects
   to the Supabase callback URL).

### G. Accept on a phone
1. Open the Vercel link on an Android or iPhone browser.
2. Sign in with Google â†’ you should land on the protected placeholder page.
3. Chrome/Android: menu â†’ **Add to Home screen**; iOS Safari: Share â†’
   **Add to Home Screen**. The app should open standalone.
4. Sign out and confirm you return to the login page.

## What I must do at the end of every stage (for the agent)
Report: files created/changed, what passes (lint/test/build), how the owner
tests it, manual steps, assumptions, and update this file.
