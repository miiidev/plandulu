import type {
  ScheduleDeliverable,
  ScheduleInput,
  ScheduleStep,
  Session,
  ScheduleResult,
  TimetableData,
} from "@/lib/schedule/types";

export function timetable(overrides: Partial<TimetableData> = {}): TimetableData {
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
    ...overrides,
  };
}

export function step(
  id: string,
  order: number,
  estHours: number,
  deliverableId: string | null,
  extra: Partial<ScheduleStep> = {},
): ScheduleStep {
  return {
    id,
    order,
    title: `Step ${id}`,
    est_hours: estHours,
    linked_criterion: null,
    deliverable_id: deliverableId,
    uncertain: false,
    done: false,
    sessions: [],
    unscheduled_hours: 0,
    ...extra,
  };
}

export function deliverable(
  id: string,
  dueDate: string | null,
  dateConfirmed = true,
): ScheduleDeliverable {
  return {
    id,
    name: `Deliverable ${id}`,
    due_date: dueDate,
    due_time: null,
    date_confirmed: dateConfirmed,
  };
}

export function session(
  id: string,
  date: string,
  start: string,
  end: string,
  done = false,
): Session {
  return { id, date, start, end, done };
}

export function sessionsOf(result: ScheduleResult, stepId: string): Session[] {
  return result.steps.find((s) => s.id === stepId)!.sessions;
}

/** "2026-12-04 08:00-09:00" strings for quick assertions. */
export function times(sessions: Session[]): string[] {
  return sessions.map((s) => `${s.date} ${s.start}-${s.end}`);
}

export function baseInput(overrides: Partial<ScheduleInput> = {}): ScheduleInput {
  return {
    deliverables: [],
    steps: [],
    timetable: timetable(),
    today: "2026-12-03", // Thursday
    now: "10:00",
    bufferDays: 1,
    ...overrides,
  };
}
