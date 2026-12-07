// Pure view logic for the Now screen (no React, no I/O, unit tested).
//
// Builds ONE day's timeline: classes, busy blocks and plan sessions placed
// on a minute grid, picks the "next up" hero session (the first not-done
// session that has not fully passed), and computes the free-time gaps
// around the now-line. Everything is derived from stored plain strings
// ("YYYY-MM-DD" dates, "HH:MM" times) — see lib/schedule/types.ts.

import { classColorKeyFor } from "@/lib/courseColors";
import type {
  CourseColorKey,
  Hhmm,
  ScheduleStep,
  TimetableData,
  YMD,
} from "@/lib/schedule/types";

/** Default display window: 8:00 am to 10:00 pm. */
export const DAY_START_MIN = 8 * 60;
export const DAY_END_MIN = 22 * 60;
/** Gaps shorter than this are not worth drawing as free time. */
export const MIN_FREE_MINUTES = 30;

export type BlockKind = "class" | "busy" | "session" | "hero" | "done";

export interface TimelineBlock {
  kind: BlockKind;
  /** Session id, class id or busy id. */
  id: string;
  /** Owning step id when the block is a plan session. */
  stepId: string | null;
  title: string;
  start: Hhmm;
  end: Hhmm;
  startMin: number;
  endMin: number;
  // W-F1 multi-plan: which plan owns this session block, its short
  // course-tag label, visual style, and assigned course color.
  planId?: string;
  courseTag?: string;
  visualVariant?: "tinted" | "outlined";
  courseColor?: CourseColorKey;
}

export interface PlanTag {
  id: string;
  label: string;
  variant: "tinted" | "outlined";
  color?: CourseColorKey;
}

export interface DayTimeline {
  blocks: TimelineBlock[];
  /** The next-up session block (also present in `blocks`). Null when no
   * not-done session remains today. */
  hero: TimelineBlock | null;
  /** Minute-of-day window to render, hour-aligned, inclusive of all blocks. */
  windowStart: number;
  windowEnd: number;
}

export interface FreeGap {
  startMin: number;
  endMin: number;
}

/** "09:05" -> 545. Invalid input is a programming error (schemas caught it). */
export function hhmmToMinutes(hhmm: Hhmm): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const floorHour = (m: number) => Math.floor(m / 60) * 60;
const ceilHour = (m: number) => Math.ceil(m / 60) * 60;

/**
 * One day's blocks without hero selection: classes (by weekday), busy
 * blocks (by date; all-day covers the default window) and plan sessions
 * (done / session kinds), sorted by start. Shared by the Now screen and
 * the Week canvas.
 */
export function collectDayBlocks(args: {
  steps: ScheduleStep[];
  timetable: TimetableData | null;
  date: YMD;
  dayOfWeek: number;
  plan?: PlanTag;
}): TimelineBlock[] {
  const { steps, timetable, date, dayOfWeek, plan } = args;
  const blocks: TimelineBlock[] = [];

  if (timetable) {
    for (const c of timetable.classes) {
      if (c.day !== dayOfWeek) continue;
      const classColor = c.color ?? classColorKeyFor(c.name, timetable.classes);
      blocks.push({
        kind: "class",
        id: c.id,
        stepId: null,
        title: c.name,
        start: c.start,
        end: c.end,
        startMin: hhmmToMinutes(c.start),
        endMin: hhmmToMinutes(c.end),
        ...(classColor ? { courseColor: classColor } : {}),
      });
    }
    for (const b of timetable.busy) {
      if (b.date !== date) continue;
      // All-day busy (null times) covers the whole default window.
      const start = b.start ?? "08:00";
      const end = b.end ?? "22:00";
      blocks.push({
        kind: "busy",
        id: b.id,
        stepId: null,
        title: b.note.trim() || "Busy",
        start,
        end,
        startMin: hhmmToMinutes(start),
        endMin: hhmmToMinutes(end),
      });
    }
  }

  const todays: Array<{
    step: ScheduleStep;
    startMin: number;
    endMin: number;
    i: number;
  }> = [];
  steps.forEach((step) => {
    step.sessions.forEach((session, i) => {
      if (session.date === date) {
        todays.push({
          step,
          startMin: hhmmToMinutes(session.start),
          endMin: hhmmToMinutes(session.end),
          i,
        });
      }
    });
  });
  todays.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  for (const t of todays) {
    const session = t.step.sessions[t.i];
    blocks.push({
      kind: session.done ? "done" : "session",
      id: session.id,
      stepId: t.step.id,
      title: t.step.title,
      start: session.start,
      end: session.end,
      startMin: t.startMin,
      endMin: t.endMin,
      ...(plan
        ? {
            planId: plan.id,
            courseTag: plan.label,
            visualVariant: plan.variant,
            ...(plan.color ? { courseColor: plan.color } : {}),
          }
        : {}),
    });
  }

  blocks.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  return blocks;
}

/**
 * Promote the next-up session to hero IN PLACE: the first (by start)
 * not-done session that has not fully passed. Mutates the block's kind
 * and returns it, or returns null when nothing qualifies.
 */
export function promoteHero(
  blocks: TimelineBlock[],
  nowMin: number,
): TimelineBlock | null {
  const hero = blocks.find((b) => b.kind === "session" && b.endMin > nowMin);
  if (hero) hero.kind = "hero";
  return hero ?? null;
}

/**
 * Build one day's timeline. `nowMin` is the current minute-of-day on
 * `date`; it only affects hero selection.
 */
export function dayTimeline(args: {
  steps: ScheduleStep[];
  timetable: TimetableData | null;
  date: YMD;
  dayOfWeek: number;
  nowMin: number;
  plan?: PlanTag;
}): DayTimeline {
  const { steps, timetable, date, dayOfWeek, nowMin, plan } = args;
  const blocks = collectDayBlocks({ steps, timetable, date, dayOfWeek, plan });
  const hero = promoteHero(blocks, nowMin);

  let windowStart = DAY_START_MIN;
  let windowEnd = DAY_END_MIN;
  for (const b of blocks) {
    windowStart = Math.min(windowStart, b.startMin);
    windowEnd = Math.max(windowEnd, b.endMin);
  }

  return {
    blocks,
    hero,
    windowStart: floorHour(windowStart),
    windowEnd: Math.max(ceilHour(windowEnd), floorHour(windowStart) + 60),
  };
}

/**
 * Free-time gaps between `fromMin` and `toMin`, given the (sorted) blocks.
 * Gaps shorter than `minMinutes` are skipped. Blocks overlapping `fromMin`
 * push the cursor past their end.
 */
export function freeGaps(
  blocks: TimelineBlock[],
  fromMin: number,
  toMin: number,
  minMinutes = MIN_FREE_MINUTES,
): FreeGap[] {
  const gaps: FreeGap[] = [];
  let cursor = fromMin;
  for (const b of blocks) {
    if (b.startMin - cursor >= minMinutes) {
      gaps.push({ startMin: cursor, endMin: b.startMin });
    }
    cursor = Math.max(cursor, b.endMin);
    if (cursor >= toMin) return gaps;
  }
  if (toMin - cursor >= minMinutes) {
    gaps.push({ startMin: cursor, endMin: toMin });
  }
  return gaps;
}

/** 110 -> "1h 50m", 60 -> "1h", 45 -> "45m". */
export function formatGapMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ---------------------------------------------------------------------------
// W-F1 multi-plan merge: several single-day timelines (one per plan, each
// with its own promoted hero) become ONE timeline — the earliest hero
// across plans stays the hero, the rest demote to plain sessions.
// ---------------------------------------------------------------------------

export function mergeDayTimelines(timelines: DayTimeline[]): DayTimeline {
  const real = timelines.filter(Boolean);
  if (real.length === 0) {
    return {
      blocks: [],
      hero: null,
      windowStart: DAY_START_MIN,
      windowEnd: DAY_END_MIN,
    };
  }
  const heroes = real
    .map((t) => t.hero)
    .filter((h): h is TimelineBlock => h !== null);
  const seenShared = new Set<string>();
  const blocks: TimelineBlock[] = [];
  for (const t of real) {
    for (const b of t.blocks) {
      // Classes and one-off busy blocks belong to the user's shared timetable,
      // so merging multiple plans must include each class/busy block only once.
      if (b.kind === "class" || b.kind === "busy") {
        const key = `${b.kind}:${b.id}`;
        if (seenShared.has(key)) continue;
        seenShared.add(key);
      }
      blocks.push(b);
    }
  }
  blocks.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  heroes.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const winner = heroes[0] ?? null;
  for (const h of heroes) {
    if (h !== winner) h.kind = "session";
  }
  let windowStart = DAY_START_MIN;
  let windowEnd = DAY_END_MIN;
  for (const b of blocks) {
    windowStart = Math.min(windowStart, b.startMin);
    windowEnd = Math.max(windowEnd, b.endMin);
  }
  return {
    blocks,
    hero: winner,
    windowStart: floorHour(windowStart),
    windowEnd: Math.max(ceilHour(windowEnd), floorHour(windowStart) + 60),
  };
}
