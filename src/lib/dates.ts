// Date/time helpers.
//
// Conventions (from the handover):
// - Dates are plain "YYYY-MM-DD" strings; times are "HH:MM" 24-hour strings.
// - Everything is local Malaysian time (Asia/Kuala_Lumpur, UTC+8, no DST).
// - UI format for dates: "Fri 18 Dec". UI format for times: "2:00 pm".
//
// The functions below are pure: no Date.now() reads, no timezone conversion.
// A "YYYY-MM-DD" parsed with parseISO is a pure calendar date, so weekday
// formatting is timezone-independent.

import {
  add,
  differenceInCalendarDays,
  format,
  isValid,
  parse,
  parseISO,
} from "date-fns";

/** Format "2026-12-18" as "Fri 18 Dec". Throws on invalid input. */
export function formatYMD(ymd: string): string {
  const date = parseISO(ymd);
  if (!isValid(date)) {
    throw new Error(`Invalid date string: ${ymd}`);
  }
  return format(date, "EEE d MMM");
}

/** Format "14:00" as "2:00 pm". Throws on invalid input. */
export function formatHhmm(hhmm: string): string {
  const date = parse(hhmm, "HH:mm", new Date(0));
  if (!isValid(date)) {
    throw new Error(`Invalid time string: ${hhmm}`);
  }
  // date-fns "a" gives AM/PM; the spec wants lowercase "am"/"pm".
  return format(date, "h:mm aa").replace("AM", "am").replace("PM", "pm");
}

/** True when the string is a valid "YYYY-MM-DD" calendar date. */
export function isValidYMD(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  return isValid(parseISO(ymd));
}

/** True when the string is a valid "HH:MM" 24-hour time (00:00-23:59). */
export function isValidHhmm(hhmm: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return false;
  const [h, m] = hhmm.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

// ---------------------------------------------------------------------------
// Day arithmetic on YMD strings (used by the scheduler)
// ---------------------------------------------------------------------------

/** Add (or subtract) whole days: addDays("2026-12-18", -1) -> "2026-12-17". */
export function addDays(ymd: string, days: number): string {
  return format(add(parseISO(ymd), { days }), "yyyy-MM-dd");
}

/**
 * Day of week with Monday = 0 … Sunday = 6 (the timetable convention).
 * weekday("2026-12-03") === 3 (Thursday).
 */
export function weekday(ymd: string): number {
  return (parseISO(ymd).getDay() + 6) % 7;
}

/** Whole calendar days from `from` to `to` (negative when to is earlier). */
export function daysBetween(from: string, to: string): number {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}
