# PlanDulu DESIGN.md

Visual source of truth, transcribed from the Figma file (PlanDulu-UI, page
"Week UI"). Register: **product** — the tool disappears into the task.
Mobile-first PWA, designed at 390px. When this file and any generated CSS
disagree, this file wins.

## Palette (tokens)

| Token | Hex | Role |
|---|---|---|
| `--primary` | `#363953` | Primary actions, hero/next-session blocks, now-line, active tab, checks, links |
| `--secondary` | `#C5C5E7` | Class blocks (with deep-navy text), labels on dark surfaces, soft borders |
| `--background` | `#F5F5FA` | App canvas |
| `--surface` | `#FFFFFF` | Cards, sheet, tab bar |
| `--deep-navy` | `#25273D` | Strongest text (titles), hover on primary, drenched surfaces (sign-in) |
| `--text-primary` | `#363953` | Body text |
| `--text-secondary` | `#777990` | Muted text, meta, placeholders |
| `--primary-surface` | `#E9E9F4` | Selected states, planned-session blocks (derived tint of primary) |
| `--border` | `#E3E3EA` | Card/input borders, dividers |
| `--track` | `#EDEDF0` | Skeletons, done blocks, progress track |
| `--grid` | `#ECECF0` | Grid lines in time views |
| `--faint` | `#A5A5B8` | Inactive icons, disabled text |
| `--urgent` | `#B45309` | Urgency ONLY (amber; earned, never decorative) |
| `--danger` | `#DC2626` | Destructive ONLY (delete my data) |

Derived pairs for urgent/danger surfaces reuse existing amber/red tints.

## Color semantics (load-bearing)

- **Primary = your next move.** Filled primary is reserved for: primary
  buttons, the next-session (hero) block, the now-line, active selection,
  toggle-on. Never decorative fills.
- **Secondary = fixed commitments.** Class blocks are secondary with
  deep-navy text.
- **Primary-surface = planned work.** Session blocks, selected chips.
- Urgency color appears only when a deadline state genuinely warrants it.

## Typography

- **One sans family** (system stack / Inter) for everything except time.
- **Mono for time data**: times, dates, durations, countdowns use the mono
  stack (`ui-monospace, "Roboto Mono", monospace`) with `tabular-nums`.
- Scale (fixed rem, ratio ~1.2): 10 / 11 / 12 / 13 / 14 / 16 / 20 / 24.
- No all-caps body. Short uppercase labels (≤4 words) only inside hero
  blocks (e.g. "NEXT UP").
- Body contrast ≥ 4.5:1. (Note: `--text-secondary` at 4.29:1 on white is
  known; prefer `#6B6D84` if a pass at AA is needed for small text.)

## Layout

- `max-w-md` column, 16px side padding, content scrolls under a fixed
  bottom tab bar. **No top app header** — screens carry their own titles.
- Bottom tab bar: 64px + safe-area, white, 1px top border, 4 tabs
  (Now `/`, Week, Brief `/start`, Settings `/settings`), icons 24px
  stroke + 10px labels. Active tab: **primary-surface pill behind the
  icon** (`#E9E9F4`), label primary. Tap targets ≥ 44px.
- Flow screens (Brief, Review) hide the tab bar and use a back-chevron
  header: `‹` + title, sub-line beneath.

### Responsive shell (Stage A)

| Breakpoint | Navigation | Content |
|---|---|---|
| `< md` (390px) | Fixed bottom tab bar (64px + safe-area) | `max-w-md` column, `pb-28` |
| `md`–`lg` (tablet ~834px) | Fixed 76px left icon rail: PD mark, Now/Week/Brief/Settings icons + 10px labels, avatar mark at the bottom | Content `pl-[76px]`, screens may widen (`Week`: 2-column bottom deck) |
| `≥ lg` (desktop ≥1024px) | Fixed 232px left sidebar: PD mark + "PlanDulu" wordmark, `+ New brief` primary CTA, nav links (icon + label, active = primary-surface row), **Active plans** list (links to `/plan?id=`), footer avatar mark + "MYT" | Content `pl-[232px]`; Week gets a persistent right inspector pane (Next Up · Today, later-today list, Plan health, .ics export); Brief + Review render side-by-side (`D2`) |

- Flow screens hide every nav variant.
- Desktop sign-in (`D3`): 50/50 split — drenched deep-navy left (ghost
  week showcase), white auth panel right.
- The sidebar's Active plans list is server-fetched in the layout
  (PlanSummary titles → `/plan?id=` links) and capped at 5 entries.
- Wide-desktop content ladder (>= xl): centered content columns widen
  progressively instead of clamping at the lg size: lg:max-w-4xl (896px),
  xl:max-w-5xl (1024px), 2xl:max-w-6xl (1152px) (Now, Plan, Settings,
  Review, Timetable, loading skeleton). Week and the D2 Brief/Review split
  stay full-bleed workspaces. Card stacks fill the extra width with grids:
  Plan is a two-column dashboard at xl (tracking left; rubric + actions
  right, alerts span both columns); Settings is two columns at lg and
  three at 2xl (notice/trial cards span the full row).
- Bottom sheets: scrim `rgba(37,39,61,0.35)`, white sheet with 20px top
  radius, 36×4 grabber.

## Components

- **Primary button**: filled primary, radius 12, height 48 (≥44), white
  semibold 15px, `active:scale-[0.98]`, no shadow. Disabled: primary-surface
  bg + faint text.
- **Secondary button**: white, 1px border, radius 12, text-secondary text.
- **Card**: white, 1px border, radius 12. **No border + shadow pairs.**
- **Input**: white, 1px border, radius 12, height 48; focus = 2px primary
  border. Values that are dates/times render in mono.
- **Session block** (on time grids): primary-surface bg, secondary border,
  radius 8. Hero (next session): filled primary, white text, secondary
  label text. Done: track bg, strikethrough, primary check.
- **Class block**: secondary bg, deep-navy text, radius 8.
- **Free time**: transparent with 1px dashed border (`--border`), mono
  label centered.
- **Now-line**: 2px primary line + 10px dot; time chip primary-surface bg,
  secondary border, mono primary text.
- **Warning banner** (urgent): amber-50 bg, amber-200 border, 8px dot,
  amber-800 text.
- **Toggle**: 44×26 pill, primary on / `#D6D6E3` off, 22px white knob.
- **Check glyph**: 16–20px circle filled primary, white check; used for
  done states and selection badges.
- **Skeletons**: `--track` blocks with `--border` outline. No spinners.

## States (every interactive component)

default, hover (border or bg darkening, never shadow+border together),
active, focus-visible (2px primary ring, offset 2), disabled, loading,
error, empty. Empty states teach the interface, never "nothing here".

## Motion

- 150–250ms, ease-out only. Motion conveys state, never decoration.
- No page-load sequences, no bounce/elastic.
- `prefers-reduced-motion`: skip to static final state everywhere.
- Sign-in canvas loop (when implemented): CSS keyframes ~3KB, 4 beats,
  7.2s cycle, pauses when tab hidden; reduced-motion shows the static
  final frame.

## Accessibility

- Tap targets ≥ 44px; no hover-only affordances.
- Focus-visible ring on all interactive elements.
- Dates as "Fri 18 Dec", times as "2:00 pm" (Asia/Kuala_Lumpur, stored as
  plain `YYYY-MM-DD` / `HH:MM` strings).

## Tailwind class mapping (mechanical swap)

- `teal-700` → `primary` (filled buttons, links, text accents)
- `teal-600` → `deep-navy` (hover/pressed on primary; timetable class
  blocks → see below)
- `teal-800` text → `deep-navy`
- `teal-50` bg → `primary-surface`
- `teal-100` / `teal-200` → `secondary`
- `teal-400` (gradients) → remove gradient, solid `primary`
- zinc neutrals remain for now; screens restyle to lavender-tinted
  neutrals (`--border`/`--track`/`--grid`) as each screen is redesigned
- Timetable class blocks (`bg-teal-600`) become the **secondary** class
  block style per semantics above
