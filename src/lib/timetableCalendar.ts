// Pure converters between the weekly-template `Class` model and
// FullCalendar events (W-… timetable grid library adoption).
//
// The timetable is a WEEKLY TEMPLATE (no fixed dates), but FullCalendar
// renders dated events. We anchor the template to the week containing
// `today`: Monday = week start, and each class lands on its weekday.

import { addDays, weekday } from "@/lib/dates";
import type { Class, Day, Hhmm, YMD } from "@/lib/schedule/types";

export interface ClassEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
}

/** Monday of the week containing `today`. */
export function weekStartOf(today: YMD): YMD {
  return addDays(today, -weekday(today));
}

/** The JS Date a class occupies in the anchored week. */
export function classToEvent(cls: Class, weekStart: YMD): ClassEvent {
  const base = parseYMD(weekStart);
  const start = addTime(addDaysOf(base, cls.day), cls.start);
  const end = addTime(addDaysOf(base, cls.day), cls.end);
  return { id: cls.id, title: cls.name, start, end };
}

/**
 * Map a FullCalendar event position back to the weekly template:
 * weekday (Monday = 0) + HH:MM start/end.
 */
export function eventToSlot(start: Date, end: Date): {
  day: Day;
  start: Hhmm;
  end: Hhmm;
} {
  return {
    day: ((start.getDay() + 6) % 7) as Day,
    start: formatHhmm(start),
    end: formatHhmm(end),
  };
}

/**
 * Copies of ONE class on other weekdays at the SAME times — the Grid-mode
 * "Also add to" repeat. Ids are unique per target day for a given `nowMs`.
 * Conflicts are NOT checked here: the editor validates every copy with
 * `classIssues` (the same rule as every other grid edit) before saving.
 */
export function repeatClassToDays(
  base: { name: string; start: Hhmm; end: Hhmm },
  days: number[],
  nowMs: number,
): Class[] {
  return days.map((day) => ({
    id: `cls-${nowMs}-${day}`,
    day: day as Day,
    name: base.name,
    start: base.start,
    end: base.end,
  }));
}

// -- internals -------------------------------------------------------------

function addDaysOf(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

function addTime(base: Date, hhmm: Hhmm): Date {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(base.getTime() + h * 3_600_000 + m * 60_000);
}

function formatHhmm(d: Date): Hhmm {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` as Hhmm;
}

function parseYMD(ymd: YMD): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// Re-exported for callers that need weekday math without date-fns.
export { weekday };
