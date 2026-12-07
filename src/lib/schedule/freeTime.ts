// Free time computation for one day.
//
// Rules (handover section 7):
// - Start with the study window.
// - Subtract that weekday's classes, busy blocks for that date, and drop the
//   whole day if it is in daysOff (or a busy block has null times = all day).
// - For today, remove everything before `now`, rounded UP to the next
//   15 minutes.
// - Keep only free blocks of at least 45 minutes.
// - Missing or skipped timetable: no classes, window 08:00–22:00, and
//   maxHoursPerDay is 3 on Monday–Friday, 4 on Saturday/Sunday.
//
// Kept sessions (done sessions, untouched steps' sessions) are passed in as
// `reserved`: they occupy the student's real time, so they shrink free time
// and usable hours.

import { weekday } from "@/lib/dates";
import { toMinutes } from "./time";
import type { Busy, Class, TimetableData, YMD } from "./types";

export interface Interval {
  /** Minutes since local midnight. */
  start: number;
  end: number;
}

export type FreeBlock = Interval;

export interface EffectiveTimetable {
  studyWindow: { start: string; end: string };
  classes: Class[];
  daysOff: YMD[];
  busy: Busy[];
  /** Maximum study hours allowed on the given date. */
  maxHoursFor(date: YMD): number;
  /** Mandatory break between sessions in a day (F7); 0 = off. */
  breakMinutes: number;
  /** Where the user prefers sessions (F7); null = chronological. */
  preferredTime: "morning" | "afternoon" | "evening" | null;
}

const DEFAULT_WINDOW = { start: "08:00", end: "22:00" };

/**
 * Normalise a stored timetable (or null when the user has no row yet) into
 * the effective rules the scheduler uses. A skipped or missing timetable
 * still respects daysOff/busy if present, but has no classes. Old rows
 * without the F7 fields already carry schema defaults (0 / null).
 */
export function effectiveTimetable(
  timetable: TimetableData | null | undefined,
): EffectiveTimetable {
  if (!timetable || timetable.skipped) {
    return {
      studyWindow: DEFAULT_WINDOW,
      classes: [],
      daysOff: timetable?.daysOff ?? [],
      busy: timetable?.busy ?? [],
      // 3 h per weekday, 4 h per weekend day.
      maxHoursFor: (date) => (weekday(date) <= 4 ? 3 : 4),
      breakMinutes: timetable?.breakMinutes ?? 0,
      preferredTime: timetable?.preferredTime ?? null,
    };
  }
  return {
    studyWindow: timetable.studyWindow,
    classes: timetable.classes,
    daysOff: timetable.daysOff,
    busy: timetable.busy,
    maxHoursFor: () => timetable.maxHoursPerDay,
    breakMinutes: timetable.breakMinutes,
    preferredTime: timetable.preferredTime,
  };
}

/** Remove `cut` from a list of blocks, splitting where needed. */
export function subtractInterval(blocks: FreeBlock[], cut: Interval): FreeBlock[] {
  const out: FreeBlock[] = [];
  for (const b of blocks) {
    if (cut.end <= b.start || cut.start >= b.end) {
      out.push(b);
      continue;
    }
    if (cut.start > b.start) {
      out.push({ start: b.start, end: Math.min(cut.start, b.end) });
    }
    if (cut.end < b.end) {
      out.push({ start: Math.max(cut.end, b.start), end: b.end });
    }
  }
  return out;
}

export interface FreeBlocksOptions {
  /**
   * Only for "today": everything before this time is removed, rounded up to
   * the next 15 minutes. Provide minutes since midnight.
   */
  nowMinutes?: number;
  /** Sessions that stay in place (done sessions etc.), as minute intervals. */
  reserved?: Interval[];
}

/** Free blocks (minutes since midnight) for one date. */
export function freeBlocksForDay(
  et: EffectiveTimetable,
  date: YMD,
  options: FreeBlocksOptions = {},
): FreeBlock[] {
  if (et.daysOff.includes(date)) return [];

  // A busy block with null times means the whole day is gone.
  for (const b of et.busy) {
    if (b.date === date && (b.start === null || b.end === null)) return [];
  }

  let blocks: FreeBlock[] = [
    {
      start: toMinutes(et.studyWindow.start),
      end: toMinutes(et.studyWindow.end),
    },
  ];

  const dayOfWeek = weekday(date);
  for (const c of et.classes) {
    if (c.day === dayOfWeek) {
      blocks = subtractInterval(blocks, {
        start: toMinutes(c.start),
        end: toMinutes(c.end),
      });
    }
  }

  for (const b of et.busy) {
    if (b.date === date && b.start !== null && b.end !== null) {
      blocks = subtractInterval(blocks, {
        start: toMinutes(b.start),
        end: toMinutes(b.end),
      });
    }
  }

  for (const r of options.reserved ?? []) {
    blocks = subtractInterval(blocks, r);
  }

  if (options.nowMinutes !== undefined) {
    // "Remove everything before now, rounded up to the next 15 minutes."
    const effectiveNow = Math.ceil(options.nowMinutes / 15) * 15;
    blocks = blocks
      .map((b) => ({ start: Math.max(b.start, effectiveNow), end: b.end }))
      .filter((b) => b.end > b.start);
  }

  // Keep only blocks of at least 45 minutes.
  const usable = blocks.filter((b) => b.end - b.start >= 45);

  // F7: preferred time of day. Blocks come out in chronological order,
  // which already places sessions morning-first. Evening preference
  // reverses the order so the latest blocks are filled first. Afternoon
  // preference lifts blocks starting from 12:00 to the front (earliest
  // afternoon first) so midday gaps fill before mornings.
  if (et.preferredTime === "evening") return usable.reverse();
  if (et.preferredTime === "afternoon") {
    const afternoon = usable.filter((b) => b.start >= 12 * 60);
    const rest = usable.filter((b) => b.start < 12 * 60);
    return [...afternoon, ...rest];
  }
  return usable;
}

/** Total free minutes across blocks. */
export function usableMinutes(blocks: FreeBlock[]): number {
  return blocks.reduce((sum, b) => sum + (b.end - b.start), 0);
}
