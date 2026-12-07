// The scheduler orchestrator: allocate hours to days (Phase 1), then lay
// them out as sessions (Phase 2).
//
// schedule({ deliverables, steps, timetable, today, now, bufferDays })
//   -> { steps, overload, needsDate }
//
// - Only steps of deliverables with a confirmed due date are scheduled.
//   Deliverables without one land in `needsDate` and their steps are left
//   untouched.
// - Finished steps are never moved.
// - Partly done steps are scheduled only for their remaining hours; their
//   done sessions are kept as they are (and occupy real time).
// - A step whose deliverable_id is null uses the nearest confirmed due date;
//   if there is none it is left unscheduled.
// - Re-planning is just calling this again from the current `now`: done
//   sessions survive, not-done sessions are regenerated.

import { allocateToDays, isStepFinished, needsDateIds, stepOwner } from "./allocate";
import { effectiveTimetable, freeBlocksForDay, type Interval } from "./freeTime";
import { layoutDay } from "./layout";
import { durationMinutes, toMinutes } from "./time";
import type {
  ScheduleInput,
  ScheduleResult,
  ScheduleStep,
  Session,
  YMD,
} from "./types";

/** Sessions of a step that survive scheduling (kept in place). */
function keptSessionsForStep(step: ScheduleStep, needsDateSet: Set<string>): Session[] {
  // W-F3: steps owned by teammates are preserved untouched and never
  // block the student's own free time.
  if (!isMine(step)) return [];
  if (isStepFinished(step)) return step.sessions; // finished: never moved
  if (step.deliverable_id && needsDateSet.has(step.deliverable_id)) {
    return step.sessions; // unconfirmed deliverable: untouched
  }
  return step.sessions.filter((s) => s.done); // re-plan: keep done sessions
}

/** W-F3: the owner of a step; missing = the student ("Me"). */
function isMine(step: ScheduleStep): boolean {
  return stepOwner(step) === "Me";
}

/** Continue "{stepId}-{n}" ids after the kept sessions so ids never collide. */
function sessionIdSeeds(steps: ScheduleStep[]): Map<string, number> {
  const seeds = new Map<string, number>();
  for (const step of steps) {
    let max = 0;
    for (const s of step.sessions) {
      const match = s.id.match(new RegExp(`^${escapeRegExp(step.id)}-(\\d+)$`));
      if (match) max = Math.max(max, Number(match[1]));
    }
    if (max > 0) seeds.set(step.id, max);
  }
  return seeds;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function schedule(input: ScheduleInput): ScheduleResult {
  const bufferDays = Math.max(0, Math.round(input.bufferDays ?? 1));
  const nowMinutes = toMinutes(input.now);
  const needsDateSet = new Set(needsDateIds(input.deliverables));

  // Kept sessions occupy the student's real time: they shrink free time and
  // count toward each day's maximum hours.
  const reservedByDate = new Map<YMD, Interval[]>();
  const reservedHoursByDate = new Map<YMD, number>();
  for (const step of input.steps) {
    for (const s of keptSessionsForStep(step, needsDateSet)) {
      const interval: Interval = {
        start: toMinutes(s.start),
        end: toMinutes(s.end),
      };
      const list = reservedByDate.get(s.date) ?? [];
      list.push(interval);
      reservedByDate.set(s.date, list);
      reservedHoursByDate.set(
        s.date,
        (reservedHoursByDate.get(s.date) ?? 0) + durationMinutes(s.start, s.end) / 60,
      );
    }
  }
  // W-F1 multi-plan: not-done sessions of OTHER plans block free time and
  // count toward daily capacity exactly like kept sessions.
  for (const s of input.reserved ?? []) {
    const interval: Interval = {
      start: toMinutes(s.start),
      end: toMinutes(s.end),
    };
    const list = reservedByDate.get(s.date) ?? [];
    list.push(interval);
    reservedByDate.set(s.date, list);
    reservedHoursByDate.set(
      s.date,
      (reservedHoursByDate.get(s.date) ?? 0) + durationMinutes(s.start, s.end) / 60,
    );
  }

  // Phase 1: allocate hours to days (teammate-owned steps excluded —
  // W-F3: they don't count against the student's personal hours).
  const allocation = allocateToDays({
    deliverables: input.deliverables,
    steps: input.steps.filter(isMine),
    timetable: input.timetable,
    today: input.today,
    now: input.now,
    bufferDays,
    reservedByDate,
    reservedHoursByDate,
  });

  // Phase 2: lay out each day.
  const et = effectiveTimetable(input.timetable);
  const idCounter = sessionIdSeeds(input.steps);
  const sessionsByStep = new Map<string, Session[]>();
  const leftoverByStep = new Map<string, number>();
  for (const day of [...allocation.piecesByDay.keys()].sort()) {
    const blocks = freeBlocksForDay(et, day, {
      nowMinutes: day === input.today ? nowMinutes : undefined,
      reserved: reservedByDate.get(day) ?? [],
    });
    const { sessionsByStep: byStep, leftoverByStep: dayLeftover } = layoutDay(
      day,
      allocation.piecesByDay.get(day)!,
      blocks,
      idCounter,
      et.breakMinutes,
    );
    for (const [stepId, list] of byStep) {
      const all = sessionsByStep.get(stepId) ?? [];
      all.push(...list);
      sessionsByStep.set(stepId, all);
    }
    for (const [stepId, minutes] of dayLeftover) {
      leftoverByStep.set(stepId, (leftoverByStep.get(stepId) ?? 0) + minutes);
    }
  }

  // Assemble the new steps, in the original order. Teammate-owned steps
  // are preserved exactly as stored (W-F3).
  const steps = input.steps.map((step): ScheduleStep => {
    if (!isMine(step)) {
      return { ...step, unscheduled_hours: 0 };
    }
    if (isStepFinished(step)) {
      return { ...step, unscheduled_hours: 0 };
    }
    if (step.deliverable_id && needsDateSet.has(step.deliverable_id)) {
      return step; // untouched
    }
    const kept = keptSessionsForStep(step, needsDateSet);
    const fresh = sessionsByStep.get(step.id) ?? [];
    const unscheduled =
      (allocation.unscheduledByStep.get(step.id) ?? 0) +
      (leftoverByStep.get(step.id) ?? 0) / 60;
    return { ...step, sessions: [...kept, ...fresh], unscheduled_hours: round2(unscheduled) };
  });

  return { steps, overload: allocation.overload, needsDate: allocation.needsDate };
}
