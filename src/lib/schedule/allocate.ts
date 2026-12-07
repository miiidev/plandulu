// Phase 1 of the scheduler: allocate hours to days.
//
// - The last working day of a deliverable is due_date - bufferDays; if that
//   is before today, today is used.
// - Deliverables are processed in order of due date, earliest first.
// - For each deliverable, its steps are processed from the highest `order`
//   to the lowest. For each step, hours are taken day by day from the last
//   working day backward to today, within each day's remaining capacity.
// - All deliverables share the same alreadyAllocated totals.
// - Whatever does not fit becomes the step's unscheduled_hours and the
//   deliverable's hoursShort in `overload`.
//
// Kept sessions (done sessions and untouched steps' sessions) are "reserved":
// they reduce a day's usable free time, and their hours count toward each
// day's capacity so re-planning never exceeds the daily maximum.

import { addDays, daysBetween } from "@/lib/dates";
import { effectiveTimetable, freeBlocksForDay, usableMinutes } from "./freeTime";
import { durationMinutes, toMinutes } from "./time";
import type {
  Interval,
} from "./freeTime";
import type {
  OverloadEntry,
  Piece,
  ScheduleDeliverable,
  ScheduleStep,
  TimetableData,
  YMD,
} from "./types";

/** A step is finished when done, or when it has sessions and all are done. */
export function isStepFinished(step: ScheduleStep): boolean {
  return step.done || (step.sessions.length > 0 && step.sessions.every((s) => s.done));
}

/** W-F3: the owner of a step; missing = the student ("Me"). */
export function stepOwner(step: ScheduleStep): string {
  return (step.owner ?? "").trim() || "Me";
}

/**
 * Remaining hours of a step: est_hours minus the hours of its done sessions
 * (0 when the step is finished).
 */
export function remainingHours(step: ScheduleStep): number {
  if (isStepFinished(step)) return 0;
  const doneHours = step.sessions
    .filter((s) => s.done)
    .reduce((sum, s) => sum + durationMinutes(s.start, s.end) / 60, 0);
  return Math.max(0, step.est_hours - doneHours);
}

/** Deliverables with a due date that is confirmed, sorted by due date. */
export function confirmedDeliverables(
  deliverables: ScheduleDeliverable[],
): ScheduleDeliverable[] {
  return deliverables
    .filter((d) => d.due_date !== null && d.date_confirmed)
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : a.due_date! > b.due_date! ? 1 : 0));
}

/** Deliverable ids that cannot be scheduled yet. */
export function needsDateIds(deliverables: ScheduleDeliverable[]): string[] {
  return deliverables
    .filter((d) => d.due_date === null || !d.date_confirmed)
    .map((d) => d.id);
}

/**
 * The deliverable a step effectively belongs to for scheduling:
 * - its own deliverable when that deliverable is confirmed,
 * - otherwise (null/unknown/unconfirmed id) the confirmed deliverable with
 *   the due date nearest to today, or null when none exists.
 *
 * `needsDateSet` lets the caller keep steps of unconfirmed deliverables
 * untouched (they are NOT re-targeted).
 */
export function effectiveDeliverableForStep(
  step: ScheduleStep,
  deliverables: ScheduleDeliverable[],
  today: YMD,
  needsDateSet: Set<string>,
): ScheduleDeliverable | null {
  const own = step.deliverable_id
    ? deliverables.find((d) => d.id === step.deliverable_id)
    : undefined;
  if (own && !needsDateSet.has(own.id)) return own;

  const confirmed = confirmedDeliverables(deliverables);
  if (confirmed.length === 0) return null;
  let best = confirmed[0];
  let bestDistance = Math.abs(daysBetween(today, best.due_date!));
  for (const d of confirmed.slice(1)) {
    const distance = Math.abs(daysBetween(today, d.due_date!));
    if (distance < bestDistance || (distance === bestDistance && d.due_date! < best.due_date!)) {
      best = d;
      bestDistance = distance;
    }
  }
  return best;
}

export interface AllocationInput {
  deliverables: ScheduleDeliverable[];
  steps: ScheduleStep[];
  timetable: TimetableData | null;
  today: YMD;
  /** Current time on `today` as an HH:MM string. */
  now: string;
  bufferDays: number;
  /** Kept sessions per date, as minute intervals (reduce free time). */
  reservedByDate: Map<YMD, Interval[]>;
  /** Hours of kept sessions per date (seed each day's allocation). */
  reservedHoursByDate: Map<YMD, number>;
}

export interface AllocationResult {
  piecesByDay: Map<YMD, Piece[]>;
  /** Hours that did not fit, per step id. */
  unscheduledByStep: Map<string, number>;
  overload: OverloadEntry[];
  needsDate: string[];
}

const EPSILON = 1e-9;

export function allocateToDays(input: AllocationInput): AllocationResult {
  const et = effectiveTimetable(input.timetable);
  const confirmed = confirmedDeliverables(input.deliverables);
  const needsDate = needsDateIds(input.deliverables);
  const needsDateSet = new Set(needsDate);

  // Effective deliverable per step (null => unschedulable or finished).
  const targetByStep = new Map<string, ScheduleDeliverable | null>();
  for (const step of input.steps) {
    if (isStepFinished(step)) {
      targetByStep.set(step.id, null); // finished: never moved
      continue;
    }
    if (step.deliverable_id && needsDateSet.has(step.deliverable_id)) {
      continue; // untouched: no entry, the caller keeps it as-is
    }
    targetByStep.set(
      step.id,
      effectiveDeliverableForStep(step, input.deliverables, input.today, needsDateSet),
    );
  }

  // Day capacity (hours), cached: min(maxHoursPerDay, usable free hours).
  const capacityCache = new Map<YMD, number>();
  const capacity = (date: YMD): number => {
    const cached = capacityCache.get(date);
    if (cached !== undefined) return cached;
    const blocks = freeBlocksForDay(et, date, {
      nowMinutes: date === input.today ? toMinutes(input.now) : undefined,
      reserved: input.reservedByDate.get(date) ?? [],
    });
    const value = Math.min(et.maxHoursFor(date), usableMinutes(blocks) / 60);
    capacityCache.set(date, value);
    return value;
  };

  // Shared allocation totals, seeded with kept-session hours so re-plans
  // never push a day past its maximum.
  const alreadyAllocated = new Map<YMD, number>(input.reservedHoursByDate);

  const piecesByDay = new Map<YMD, Piece[]>();
  const unscheduledByStep = new Map<string, number>();
  const overloadMap = new Map<string, number>();

  for (const deliverable of confirmed) {
    const steps = input.steps
      .filter((s) => targetByStep.get(s.id) === deliverable)
      .sort((a, b) => b.order - a.order); // highest order first

    // Last working day: due - buffer, never before today.
    const rawLastWorking = addDays(deliverable.due_date!, -input.bufferDays);
    const lastWorking = rawLastWorking < input.today ? input.today : rawLastWorking;

    for (const step of steps) {
      let remaining = remainingHours(step);
      let day = lastWorking;
      while (remaining > EPSILON && day >= input.today) {
        const free = capacity(day) - (alreadyAllocated.get(day) ?? 0);
        if (free > EPSILON) {
          const take = Math.min(remaining, free);
          const pieces = piecesByDay.get(day) ?? [];
          pieces.push({
            stepId: step.id,
            deliverableId: deliverable.id,
            dueDate: deliverable.due_date!,
            stepOrder: step.order,
            hours: take,
          });
          piecesByDay.set(day, pieces);
          alreadyAllocated.set(day, (alreadyAllocated.get(day) ?? 0) + take);
          remaining -= take;
        }
        if (remaining > EPSILON) day = addDays(day, -1);
      }
      if (remaining > EPSILON) {
        unscheduledByStep.set(step.id, remaining);
        overloadMap.set(deliverable.id, (overloadMap.get(deliverable.id) ?? 0) + remaining);
      }
    }
  }

  // Steps with no confirmed deliverable at all are left unscheduled
  // (no overload entry, because no deliverable is missing time).
  for (const step of input.steps) {
    if (
      targetByStep.has(step.id) &&
      targetByStep.get(step.id) === null &&
      !isStepFinished(step)
    ) {
      unscheduledByStep.set(step.id, remainingHours(step));
    }
  }

  const overload: OverloadEntry[] = [...overloadMap.entries()]
    .filter(([, hours]) => hours > EPSILON)
    .map(([deliverableId, hoursShort]) => ({
      deliverableId,
      hoursShort: Math.round(hoursShort * 100) / 100,
    }));

  return { piecesByDay, unscheduledByStep, overload, needsDate };
}
