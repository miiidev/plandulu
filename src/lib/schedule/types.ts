// Data shapes for the scheduler. This is the ONE place where the shared
// JSON shapes (timetable, session) are defined as TypeScript types + Zod
// schemas; every other module imports from here.
//
// Conventions: dates are plain "YYYY-MM-DD" (YMD) strings, times are
// "HH:MM" 24-hour (Hhmm) strings, in local Malaysian time. Never Date
// objects in stored data.

import { z } from "zod";
import { isValidHhmm, isValidYMD } from "@/lib/dates";

export type Hhmm = string; // "08:00"
export type YMD = string; // "2026-12-18"
/** Day of week, Monday = 0 … Sunday = 6. */
export type Day = 0 | 1 | 2 | 3 | 4 | 5 | 6;

// ---------------------------------------------------------------------------
// Primitive schemas
// ---------------------------------------------------------------------------

export const hhmmSchema = z
  .string()
  .refine(isValidHhmm, { message: "Invalid time, expected HH:MM (24-hour)" });

export const ymdSchema = z
  .string()
  .refine(isValidYMD, { message: "Invalid date, expected YYYY-MM-DD" });

// ---------------------------------------------------------------------------
// Timetable (full shape; stored as jsonb in the timetables table)
// ---------------------------------------------------------------------------

export const classSchema = z.object({
  id: z.string().min(1),
  /** Monday = 0 … Sunday = 6. */
  day: z.number().int().min(0).max(6),
  start: hhmmSchema,
  end: hhmmSchema,
  name: z.string().min(1).max(100),
});

export const busySchema = z.object({
  id: z.string().min(1),
  date: ymdSchema,
  /** null times mean "all day". */
  start: hhmmSchema.nullable(),
  end: hhmmSchema.nullable(),
  note: z.string().max(200),
});

export const timetableSchema = z.object({
  version: z.literal(1),
  /** User chose "Skip for now": no classes, default window, 3/4 h per day. */
  skipped: z.boolean(),
  studyWindow: z.object({ start: hhmmSchema, end: hhmmSchema }),
  maxHoursPerDay: z.number().min(1).max(12),
  classes: z.array(classSchema),
  daysOff: z.array(ymdSchema),
  busy: z.array(busySchema),
});

export type TimetableData = z.infer<typeof timetableSchema>;
export type Class = z.infer<typeof classSchema>;
export type Busy = z.infer<typeof busySchema>;

// ---------------------------------------------------------------------------
// Session (a placed study block; part of a step inside PlanData)
// ---------------------------------------------------------------------------

export const sessionSchema = z.object({
  id: z.string().min(1),
  date: ymdSchema,
  start: hhmmSchema,
  end: hhmmSchema,
  done: z.boolean(),
});

export type Session = z.infer<typeof sessionSchema>;

// ---------------------------------------------------------------------------
// Scheduler input/output (slices of PlanData)
// ---------------------------------------------------------------------------

export interface ScheduleDeliverable {
  id: string;
  name: string;
  due_date: YMD | null;
  due_time: Hhmm | null;
  /** Only deliverables with a due date AND date_confirmed are scheduled. */
  date_confirmed: boolean;
}

export interface ScheduleStep {
  id: string;
  order: number;
  title: string;
  est_hours: number;
  deliverable_id: string | null;
  done: boolean;
  sessions: Session[];
  unscheduled_hours: number;
}

export interface ScheduleInput {
  deliverables: ScheduleDeliverable[];
  steps: ScheduleStep[];
  timetable: TimetableData | null;
  today: YMD;
  /** Current time (assumed to be on `today`). Never read inside; tests are deterministic. */
  now: Hhmm;
  /** Deliverable's last working day = due date - bufferDays (default 1). */
  bufferDays?: number;
}

export interface OverloadEntry {
  deliverableId: string;
  hoursShort: number;
}

export interface ScheduleResult {
  /** Same steps, in the same order, with updated sessions/unscheduled_hours. */
  steps: ScheduleStep[];
  overload: OverloadEntry[];
  /** Deliverable ids that cannot be scheduled (no date or unconfirmed date). */
  needsDate: string[];
}

/** Hours allocated to one step on one day (Phase 1 output, Phase 2 input). */
export interface Piece {
  stepId: string;
  deliverableId: string | null;
  /** Due date of the piece's (effective) deliverable — ordering key. */
  dueDate: YMD;
  stepOrder: number;
  hours: number;
}
