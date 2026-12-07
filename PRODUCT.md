# Product

## Register

product

## Users

Malaysian university students on a phone (390px PWA). Context: checking the
app one-handed between classes, often outdoors in KL daylight glare, needing
to answer "what do I work on next?" in under 3 seconds. Job: paste an
assignment brief, confirm what the AI read, and get a realistic schedule that
fits around their real timetable, then tick sessions off as life happens.

## Product Purpose

PlanDulu (Assignment Divider) reads a pasted assignment brief with AI (JSON
only — never writes content), then plain TypeScript code schedules the work
backward from the due date into the student's real free time. Success: a live
PWA where sessions are tickable, movable, re-plannable, and the student sees
a dependable plan, never the mechanics.

## Brand Personality

Calm, concrete, dependable. Plain-spoken labels, zero hype, no gamification,
no emoji soup. The tool disappears into the task.

## Anti-references

- AI student-planner slop: purple/indigo gradients, dark neon themes,
  streaks/XP, glassmorphism cards, hero-metric countdown blocks, emoji-heavy
  microcopy.
- The anti-slop counter-reflex: cream/sand editorial minimalism with display
  serifs in UI labels.
- Desktop SaaS dashboard patterns that don't fit a 390px phone.

## Design Principles

1. Glanceable in 3 seconds: the next session is the single most prominent
   element on the screen.
2. Urgency is earned: teal by default; amber only when a deadline is
   genuinely near.
3. Data, not decoration: marks %, due dates, durations are quiet functional
   signals, never decorative numbers.
4. Earned familiarity: standard affordances, one sans family, one consistent
   component vocabulary with full states (default/hover/focus/active/
   disabled/loading/error/empty).
5. Mobile-first reality: 390px, tap targets at least 44px, no hover-only
   actions, light theme for outdoor glare.

## Accessibility & Inclusion

- WCAG AA: body text contrast at least 4.5:1, large text at least 3:1.
- Tap targets at least 44px; no hover-only actions.
- Teal-700 focus-visible ring on every interactive element.
- English UI; dates as "Fri 18 Dec", times as "2:00 pm", Asia/Kuala_Lumpur.
- Reduced-motion alternatives for any motion.
