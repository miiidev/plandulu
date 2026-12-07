// Pure view logic for the Plan screen (no React, no I/O, unit tested):
// - splitting sessions into Overdue / Today / Upcoming (next 14 days) / Later
// - deriving the overload banner data from stored unscheduled_hours
// - deliverables that still need a date
// - per-deliverable progress (done hours over total hours)

import { addDays } from "@/lib/dates";
import { isStepFinished } from "@/lib/schedule/allocate";
import { durationMinutes } from "@/lib/schedule/time";
import type {
  Hhmm,
  OverloadEntry,
  PlanData,
  ScheduleDeliverable,
  ScheduleStep,
  Session,
  YMD,
} from "@/lib/schedule/types";

export interface SessionRow {
  step: ScheduleStep;
  session: Session;
}

export interface DayGroup {
  date: YMD;
  rows: SessionRow[];
}

export interface SessionGroups {
  /** Not-done sessions whose time has passed. */
  overdue: SessionRow[];
  today: SessionRow[];
  /** Today < date <= today + 14 days, grouped by date. */
  upcoming: DayGroup[];
  /** date > today + 14 days (shown collapsed). */
  later: DayGroup[];
}

/** True when a session's time has fully passed. */
export function sessionIsPast(session: Session, today: YMD, now: Hhmm): boolean {
  if (session.date < today) return true;
  if (session.date > today) return false;
  return session.end <= now;
}

const UPCOMING_DAYS = 14;

/** Group all sessions of all steps into Overdue/Today/Upcoming/Later. */
export function groupSessions(
  steps: ScheduleStep[],
  today: YMD,
  now: Hhmm,
): SessionGroups {
  const rows: SessionRow[] = [];
  for (const step of steps) {
    for (const session of step.sessions) {
      rows.push({ step, session });
    }
  }
  rows.sort((a, b) =>
    (a.session.date + a.session.start).localeCompare(b.session.date + b.session.start),
  );

  const cutoff = addDays(today, UPCOMING_DAYS);
  const overdue: SessionRow[] = [];
  const todayRows: SessionRow[] = [];
  const upcomingMap = new Map<YMD, SessionRow[]>();
  const laterMap = new Map<YMD, SessionRow[]>();

  for (const row of rows) {
    if (sessionIsPast(row.session, today, now)) {
      // Past and not done -> Overdue. Past and done -> history (already
      // reflected in the progress bars), not shown in any list.
      if (!row.session.done) overdue.push(row);
    } else if (row.session.date === today) {
      todayRows.push(row);
    } else if (row.session.date <= cutoff) {
      const list = upcomingMap.get(row.session.date) ?? [];
      list.push(row);
      upcomingMap.set(row.session.date, list);
    } else {
      const list = laterMap.get(row.session.date) ?? [];
      list.push(row);
      laterMap.set(row.session.date, list);
    }
  }

  const toGroups = (map: Map<YMD, SessionRow[]>): DayGroup[] =>
    [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, rows]) => ({ date, rows }));

  return {
    overdue,
    today: todayRows,
    upcoming: toGroups(upcomingMap),
    later: toGroups(laterMap),
  };
}

/** Overload banner data, derived from stored unscheduled_hours. */
export function overloadFromSteps(
  deliverables: ScheduleDeliverable[],
  steps: ScheduleStep[],
): OverloadEntry[] {
  const hoursById = new Map<string, number>();
  for (const step of steps) {
    if (step.deliverable_id && step.unscheduled_hours > 0) {
      hoursById.set(
        step.deliverable_id,
        (hoursById.get(step.deliverable_id) ?? 0) + step.unscheduled_hours,
      );
    }
  }
  return deliverables
    .filter((d) => (hoursById.get(d.id) ?? 0) > 0)
    .map((d) => ({
      deliverableId: d.id,
      hoursShort: Math.round((hoursById.get(d.id) ?? 0) * 100) / 100,
    }));
}

/** Deliverables that cannot be scheduled yet (no date or unconfirmed). */
export function needsDateDeliverables(
  deliverables: ScheduleDeliverable[],
): Array<{ id: string; name: string }> {
  return deliverables
    .filter((d) => d.due_date === null || !d.date_confirmed)
    .map((d) => ({ id: d.id, name: d.name }));
}

/** Per-deliverable progress: done hours over total hours. */
export function progressByDeliverable(
  steps: ScheduleStep[],
): Map<string, { doneHours: number; totalHours: number }> {
  const map = new Map<string, { doneHours: number; totalHours: number }>();
  for (const step of steps) {
    if (!step.deliverable_id) continue;
    const entry = map.get(step.deliverable_id) ?? { doneHours: 0, totalHours: 0 };
    entry.totalHours += step.est_hours;
    // A finished step counts as fully done; otherwise count done sessions.
    entry.doneHours += isStepFinished(step)
      ? step.est_hours
      : step.sessions
          .filter((s) => s.done)
          .reduce((sum, s) => sum + durationMinutes(s.start, s.end) / 60, 0);
    map.set(step.deliverable_id, entry);
  }
  return map;
}

/**
 * Sidebar / header stats for one plan (desktop "Active plans" cards):
 * the earliest confirmed-or-not due date and the overall done-hours
 * percentage. Pure — no clock reads.
 */
export function planHeaderStats(data: PlanData): {
  dueDate: YMD | null;
  percent: number;
} {
  const dueDate =
    data.deliverables
      .map((d) => d.due_date)
      .filter((d): d is YMD => d !== null)
      .sort()[0] ?? null;
  const progress = progressByDeliverable(data.steps);
  let doneHours = 0;
  let totalHours = 0;
  for (const entry of progress.values()) {
    doneHours += entry.doneHours;
    totalHours += entry.totalHours;
  }
  const percent =
    totalHours > 0
      ? Math.min(100, Math.round((doneHours / totalHours) * 100))
      : 0;
  return { dueDate, percent };
}
