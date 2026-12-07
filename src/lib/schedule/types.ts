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

/** The course palette keys (Pandan leads; DB enum — never rename). */
export const COURSE_COLOR_VALUES = [
  "indigo",
  "teal",
  "plum",
  "ocean",
  "forest",
  "slate",
  // Extended palette (appended so existing stored colors/auto-assignment
  // never shift).
  "rose",
  "cocoa",
  "olive",
  "violet",
] as const;

export const courseColorSchema = z.enum(COURSE_COLOR_VALUES);
export type CourseColorKey = z.infer<typeof courseColorSchema>;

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
  /** Optional subject color override (shared across classes with the same name). */
  color: courseColorSchema.optional(),
});

export const busySchema = z.object({
  id: z.string().min(1),
  date: ymdSchema,
  /** null times mean "all day". */
  start: hhmmSchema.nullable(),
  end: hhmmSchema.nullable(),
  note: z.string().max(200),
});

/** Allowed mandatory break lengths between sessions (F7; 0 = off). */
export const BREAK_MINUTES = [0, 10, 15, 30] as const;

export const breakMinutesSchema = z
  .union([z.literal(0), z.literal(10), z.literal(15), z.literal(30)])
  .default(0);

export const preferredTimeSchema = z
  .enum(["morning", "afternoon", "evening"])
  .nullable()
  .default(null);

export const timetableSchema = z.object({
  version: z.literal(1),
  /** User chose "Skip for now": no classes, default window, 3/4 h per day. */
  skipped: z.boolean(),
  studyWindow: z.object({ start: hhmmSchema, end: hhmmSchema }),
  maxHoursPerDay: z.number().min(1).max(12),
  // F7 study-habit settings. `.default()` keeps OLD stored rows and old
  // backups valid: missing = 0 (no breaks) / null (no preference).
  breakMinutes: breakMinutesSchema,
  preferredTime: preferredTimeSchema,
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
  /** Rubric criterion this step mainly serves (AI or manual). */
  linked_criterion: string | null;
  deliverable_id: string | null;
  /** The model was unsure about the estimate. */
  uncertain: boolean;
  done: boolean;
  sessions: Session[];
  unscheduled_hours: number;
  /** W-F3 group assignments: who owns this step; missing = "Me". */
  owner?: string;
}

export interface ScheduleInput {
  deliverables: ScheduleDeliverable[];
  steps: ScheduleStep[];
  timetable: TimetableData | null;
  today: YMD;
  /** Current time (assumed to be on `today`). Never read inside; tests are deterministic. */
  now: Hhmm;
  /**
   * External reserved sessions (W-F1 multi-plan): not-done sessions of
   * OTHER plans. They block free time and count toward daily capacity
   * exactly like this plan's kept sessions. Never returned or modified.
   */
  reserved?: Session[];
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

// ---------------------------------------------------------------------------
// PlanData (full shape; stored as jsonb in the plans table)
// ---------------------------------------------------------------------------

export const deliverableSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(300),
  due_date: ymdSchema.nullable(),
  due_time: hhmmSchema.nullable(),
  /** Set by the AI when it had to work the date out. */
  due_date_assumed: z.boolean(),
  /** The student confirmed or set the date. */
  date_confirmed: z.boolean(),
  weight_percent: z.number().nullable(),
});

export const rubricItemSchema = z.object({
  criterion: z.string().min(1),
  weight_percent: z.number().nullable(),
  source_quote: z.string(),
  quote_unverified: z.boolean().optional(),
});

export const planStepSchema = z.object({
  id: z.string().min(1),
  order: z.number(),
  title: z.string().min(1).max(300),
  est_hours: z.number().positive(),
  linked_criterion: z.string().nullable(),
  deliverable_id: z.string().nullable(),
  uncertain: z.boolean(),
  /** Used when a step has no sessions. */
  done: z.boolean(),
  sessions: z.array(sessionSchema),
  unscheduled_hours: z.number().min(0),
  // W-F3 group assignments: who owns this step. Optional so every old
  // row and backup stays valid; missing = "Me" (see allocate.stepOwner).
  owner: z.string().max(40).optional(),
});

export const planDataSchema = z.object({
  version: z.literal(1),
  source: z.enum(["ai", "manual"]),
  model: z.string().nullable(),
  deliverables: z.array(deliverableSchema),
  rubric: z.array(rubricItemSchema),
  format_requirements: z.object({
    word_count: z.string().nullable(),
    citation_style: z.string().nullable(),
    other: z.string().nullable(),
  }),
  warnings: z.array(z.string()),
  steps: z.array(planStepSchema),
  settings: z.object({ bufferDays: z.number().int().min(0).max(7) }),
  // Optional per-plan course accent color for multi-plan calendars.
  // Missing on old rows / backups -> auto-assigned by assignPlanColors().
  color: courseColorSchema.optional(),
  // Optional short course nickname ("FYP", "Stats") shown on calendar
  // blocks and filter pills. Missing on old rows / backups falls back to
  // courseTagOf(title). Optional so every existing row stays valid.
  shortLabel: z.string().trim().min(1).max(16).optional(),
});

export type Deliverable = z.infer<typeof deliverableSchema>;
export type PlanData = z.infer<typeof planDataSchema>;
