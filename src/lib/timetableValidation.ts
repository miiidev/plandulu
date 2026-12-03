// Pure timetable validation and helpers — no React, no I/O, unit tested.
//
// Rules (handover section 8.2):
// - Class end time must be after the start time.
// - No overlapping classes on the same day.
// - Study window end must be after its start.
// - Max hours per day is a whole number from 1 to 12.
// - "Copy to other days" copies the selected day's classes onto the chosen
//   days (replacing what was there).

import { timetableSchema, BREAK_MINUTES, type Busy, type Class, type Day, type TimetableData } from "./schedule/types";
import { isValidHhmm, isValidYMD } from "./dates";

export interface ValidationIssue {
  /** Rough location, e.g. "studyWindow", "day:2", "class:<id>". */
  field: string;
  message: string;
}

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** A fresh timetable with the defaults (08:00–22:00, 4 h/day, no classes). */
export function defaultTimetable(): TimetableData {
  return {
    version: 1,
    skipped: false,
    studyWindow: { start: "08:00", end: "22:00" },
    maxHoursPerDay: 4,
    breakMinutes: 0,
    preferredTime: null,
    classes: [],
    daysOff: [],
    busy: [],
  };
}

/** The timetable saved when the user chooses "Skip for now". */
export function skippedTimetable(): TimetableData {
  // Built explicitly (no spread) so minifiers never see a duplicate
  // "skipped" key from inlining defaultTimetable().
  return {
    version: 1,
    skipped: true,
    studyWindow: { start: "08:00", end: "22:00" },
    maxHoursPerDay: 4,
    breakMinutes: 0,
    preferredTime: null,
    classes: [],
    daysOff: [],
    busy: [],
  };
}

/**
 * True when [start, end) and [otherStart, otherEnd) share time.
 * HH:MM strings compare correctly because they are zero-padded.
 */
export function timesOverlap(
  start: string,
  end: string,
  otherStart: string,
  otherEnd: string,
): boolean {
  return start < otherEnd && otherStart < end;
}

/** Issues for one class being added/edited (shape + overlap on its day). */
export function classIssues(
  cls: { day: number; start: string; end: string; name: string },
  existing: Class[],
  excludeId?: string,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const name = cls.name.trim();

  if (name.length < 1 || name.length > 100) {
    issues.push({ field: "name", message: "Name must be 1 to 100 characters." });
  }
  if (!Number.isInteger(cls.day) || cls.day < 0 || cls.day > 6) {
    issues.push({ field: "day", message: "Invalid day." });
  }
  if (!(cls.start < cls.end)) {
    issues.push({
      field: "times",
      message: "End time must be after the start time.",
    });
  } else {
    for (const c of existing) {
      if (c.id === excludeId) continue;
      if (c.day === cls.day && timesOverlap(cls.start, cls.end, c.start, c.end)) {
        issues.push({
          field: "times",
          message: `Overlaps "${c.name}" on ${DAY_NAMES[c.day]}.`,
        });
        break;
      }
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Days off and one-off busy blocks (phase 2 feature F1)
// ---------------------------------------------------------------------------

/** Issues for one busy block being added/edited (date, times, note). */
export function busyIssues(b: {
  date: string;
  start: string | null;
  end: string | null;
  note: string,
}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const note = b.note.trim();
  if (note.length > 200) {
    issues.push({ field: "note", message: "Note must be at most 200 characters." });
  }
  if (!isValidYMD(b.date)) {
    issues.push({ field: "date", message: "Pick a valid date." });
  }
  // Empty strings mean "not filled in" from the form; both empty = all day.
  const start = b.start === "" ? null : b.start;
  const end = b.end === "" ? null : b.end;
  if ((start === null) !== (end === null)) {
    issues.push({
      field: "times",
      message:
        "Leave both times empty for an all-day block, or fill in both.",
    });
  } else if (start !== null && end !== null) {
    if (!isValidHhmm(start) || !isValidHhmm(end)) {
      issues.push({ field: "times", message: "Times must be valid HH:MM (24-hour)." });
    } else if (!(start < end)) {
      issues.push({ field: "times", message: "End time must be after the start time." });
    }
  }
  return issues;
}

/** Adds a date to daysOff: deduplicated and sorted. */
export function addDayOff(daysOff: string[], date: string): string[] {
  if (daysOff.includes(date)) return daysOff;
  return [...daysOff, date].sort();
}

/** Issues for a date being added as a day off. */
export function dayOffIssues(date: string, existing: string[]): ValidationIssue[] {
  if (!isValidYMD(date)) {
    return [{ field: "date", message: "Pick a valid date." }];
  }
  if (existing.includes(date)) {
    return [{ field: "date", message: "That day is already a day off." }];
  }
  return [];
}

/** A sorted busy list for display (by date, then by start; all-day first). */
export function sortBusy(busy: Busy[]): Busy[] {
  return [...busy].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    const aStart = a.start ?? "00:00";
    const bStart = b.start ?? "00:00";
    return aStart.localeCompare(bStart);
  });
}

/** All issues for a whole timetable (each overlap reported once per day). */
export function validateTimetable(t: TimetableData): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!(t.studyWindow.start < t.studyWindow.end)) {
    issues.push({
      field: "studyWindow",
      message: "Study window end must be after its start.",
    });
  }
  if (!Number.isInteger(t.maxHoursPerDay) || t.maxHoursPerDay < 1 || t.maxHoursPerDay > 12) {
    issues.push({
      field: "maxHoursPerDay",
      message: "Maximum hours per day must be a whole number from 1 to 12.",
    });
  }
  if (!BREAK_MINUTES.includes(t.breakMinutes)) {
    issues.push({
      field: "breakMinutes",
      message: "Breaks must be off (0), 10, 15 or 30 minutes.",
    });
  }

  const byDay = new Map<number, Class[]>();
  for (const c of t.classes) {
    if (!Number.isInteger(c.day) || c.day < 0 || c.day > 6) {
      issues.push({ field: `class:${c.id}`, message: "Invalid day." });
    } else {
      const list = byDay.get(c.day) ?? [];
      list.push(c);
      byDay.set(c.day, list);
    }
    const name = c.name.trim();
    if (name.length < 1 || name.length > 100) {
      issues.push({ field: `class:${c.id}`, message: "Class names must be 1 to 100 characters." });
    }
    if (!(c.start < c.end)) {
      issues.push({
        field: `class:${c.id}`,
        message: `"${c.name}": end time must be after the start time.`,
      });
    }
  }

  for (const [day, classes] of byDay) {
    const sorted = [...classes].sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i - 1].end > sorted[i].start) {
        issues.push({
          field: `day:${day}`,
          message: `On ${DAY_NAMES[day]}, "${sorted[i - 1].name}" and "${sorted[i].name}" overlap.`,
        });
      }
    }
  }

  // Days off and one-off busy blocks (F1): shape + per-entry rules.
  for (const d of t.daysOff) {
    if (!isValidYMD(d)) {
      issues.push({ field: `daysOff:${d}`, message: "A day off has an invalid date." });
    }
  }
  for (const b of t.busy) {
    if (!isValidYMD(b.date)) {
      issues.push({ field: `busy:${b.id}`, message: "A one-off block has an invalid date." });
    }
    if ((b.start === null) !== (b.end === null)) {
      issues.push({
        field: `busy:${b.id}`,
        message:
          "A one-off block must be all day (both times empty) or have both times.",
      });
    } else if (b.start !== null && b.end !== null && !(b.start < b.end)) {
      issues.push({
        field: `busy:${b.id}`,
        message: "A one-off block's end time must be after its start time.",
      });
    }
    if (b.note.length > 200) {
      issues.push({ field: `busy:${b.id}`, message: "A one-off block's note must be at most 200 characters." });
    }
  }

  // Final shape check (catches anything the specific rules missed).
  if (!timetableSchema.safeParse(t).success) {
    issues.push({ field: "data", message: "The timetable data is not valid." });
  }

  return issues;
}

/**
 * Copies of the given classes for the target days, with fresh ids.
 * The caller replaces whatever the target days currently hold.
 */
export function copyClassesToDays(
  source: Class[],
  targetDays: Day[],
  newId: () => string = () => crypto.randomUUID(),
): Class[] {
  const copies: Class[] = [];
  for (const day of targetDays) {
    for (const c of source) {
      copies.push({ id: newId(), day, start: c.start, end: c.end, name: c.name });
    }
  }
  return copies;
}
