// Multi-plan unified scheduling (W-F1, no React, no I/O, unit tested).
//
// Every plan is scheduled in ITS OWN free time, with every OTHER active
// plan's not-done sessions reserved as blocked time — so re-planning one
// course can never double-book a slot another course already holds.
//
// - `replanAllPlans` (Option B, "Re-plan all"): plans are processed in
//   order of nearest confirmed due date (most urgent first), and each
//   plan's freshly generated sessions become reserved time for the rest.
// - `courseTagOf`: the short label filter pills show ("BEN 3223").
// - `reservedSessionsFrom`: one plan's not-done sessions as Busy-style
//   blocks (used for previews and the reserved injector).

import { addDays, daysBetween, weekday } from "@/lib/dates";
import { schedule } from "@/lib/schedule/schedule";
import type {
  PlanData,
  ScheduleDeliverable,
  ScheduleResult,
  ScheduleStep,
  Session,
  TimetableData,
  YMD,
} from "@/lib/schedule/types";

export interface PlanDoc {
  id: string;
  title: string;
  data: PlanData;
}

/** Short label for filter pills: the leading course-code tokens. */
export function courseTagOf(title: string): string {
  const tokens = title.trim().split(/\s+/);
  const out: string[] = [];
  for (const token of tokens) {
    // Course-code shaped: "BEN", "3223", "LAB3012".
    if (/^[A-Za-z]{2,4}\d{0,4}$/.test(token) || /^\d{3,4}$/.test(token)) {
      out.push(token);
      if (out.length === 2) break;
    } else if (out.length === 0) {
      // No course code — fall back to the first word, truncated.
      out.push(token.slice(0, 12));
      break;
    } else {
      break;
    }
  }
  return (out.join(" ") || title.slice(0, 12)).trim();
}

/**
 * The label calendar blocks and filter pills show for a plan: the
 * student's custom short nickname ("FYP", "Stats") when set, otherwise
 * the course-code tag derived from the title.
 */
export function planShortLabel(
  title: string,
  data?: Pick<PlanData, "shortLabel">,
): string {
  const custom = data?.shortLabel?.trim();
  return custom && custom.length > 0 ? custom : courseTagOf(title);
}

/** One plan's not-done sessions (they occupy the student's real time). */
export function reservedSessionsFrom(data: PlanData): Session[] {
  const out: Session[] = [];
  for (const step of data.steps) {
    for (const session of step.sessions) {
      if (!session.done) out.push(session);
    }
  }
  return out;
}

/**
 * Nearest confirmed due date of a plan (null when none is confirmed).
 * Unconfirmed deliverables sort last.
 */
function nearestDue(data: PlanData): YMD | null {
  const dates = data.deliverables
    .filter((d) => d.date_confirmed && d.due_date)
    .map((d) => d.due_date as string)
    .sort();
  return dates[0] ?? null;
}

export interface ReplannedPlan {
  id: string;
  data: PlanData;
}

export interface ReplanAllResult {
  plans: ReplannedPlan[];
  /** Plans processed first (most urgent due dates). */
  order: string[];
}

/**
 * Option B ("Re-plan all"): process every active plan, most urgent
 * confirmed due date first. Each plan is scheduled with every OTHER
 * plan's not-done sessions reserved (current sessions for plans not yet
 * re-processed, fresh sessions for plans already re-processed) so no two
 * courses ever share a slot. Plans without any confirmed due date keep
 * their sessions untouched and are processed last.
 */
export function replanAllPlans(args: {
  plans: PlanDoc[];
  timetable: TimetableData | null;
  today: YMD;
  now: string;
}): ReplanAllResult {
  const { plans, timetable, today, now } = args;

  const sorted = [...plans].sort((a, b) => {
    const da = nearestDue(a.data);
    const db = nearestDue(b.data);
    if (da && db) return da.localeCompare(db);
    if (da) return -1;
    if (db) return 1;
    return 0;
  });

  const byId = new Map<string, PlanData>();
  for (const p of plans) {
    byId.set(p.id, p.data);
  }

  const order: string[] = [];
  const out: ReplannedPlan[] = [];
  for (const plan of sorted) {
    // Reserved = every OTHER plan's not-done sessions at their LATEST
    // state (plans already re-processed contribute their fresh sessions).
    const reservedForPlan: Session[] = [];
    for (const other of plans) {
      if (other.id === plan.id) continue;
      reservedForPlan.push(...reservedSessionsFrom(byId.get(other.id)!));
    }
    const result = schedule({
      deliverables: plan.data.deliverables,
      steps: plan.data.steps,
      timetable,
      today,
      now,
      bufferDays: plan.data.settings.bufferDays,
      reserved: reservedForPlan,
    });
    byId.set(plan.id, { ...plan.data, steps: result.steps });
    out.push({ id: plan.id, data: byId.get(plan.id)! });
    order.push(plan.id);
  }

  return {
    plans: out,
    order,
  };
}

/**
 * Schedule one plan's steps while reserving every OTHER plan's not-done
 * sessions, so saving a new or edited brief never double-books a slot
 * another active plan already holds (the Review editor's save action).
 * `excludeId` skips the plan currently being edited.
 */
export function scheduleWithExistingPlans(args: {
  deliverables: ScheduleDeliverable[];
  steps: ScheduleStep[];
  timetable: TimetableData | null;
  today: YMD;
  now: string;
  bufferDays?: number;
  existing: PlanDoc[];
  excludeId?: string | null;
}): ScheduleResult {
  const reserved: Session[] = [];
  for (const p of args.existing) {
    if (args.excludeId && p.id === args.excludeId) continue;
    reserved.push(...reservedSessionsFrom(p.data));
  }
  return schedule({
    deliverables: args.deliverables,
    steps: args.steps,
    timetable: args.timetable,
    today: args.today,
    now: args.now,
    bufferDays: args.bufferDays,
    reserved,
  });
}

/** Weekend sessions of a plan (Sat/Sun), not done — used by tests/UI. */
export function weekendSessionsOf(data: PlanData, weekStart: YMD): Session[] {
  const weekEndDate = addDays(weekStart, 6);
  const out: Session[] = [];
  for (const step of data.steps) {
    for (const session of step.sessions) {
      if (session.done) continue;
      if (session.date < weekStart || session.date > weekEndDate) continue;
      const day = weekday(session.date);
      if (day === 5 || day === 6) out.push(session); // Sat/Sun
    }
  }
  return out;
}

/** Days until a plan's nearest confirmed due date (null when none). */
export function daysUntilDue(data: PlanData, today: YMD): number | null {
  const due = nearestDue(data);
  return due === null ? null : daysBetween(today, due);
}
