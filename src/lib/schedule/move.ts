// Move one session to the next free time.
//
// "Find the next free time after the session's current end that is no later
// than the end of the last working day, respecting each day's capacity.
// If found, move it; otherwise report no free time."
//
// - The last working day is that of the step's (effective) deliverable:
//   due date - bufferDays, never before today.
// - Free time comes from the timetable (classes, busy, daysOff, study
//   window) minus all OTHER sessions of the plan, and minus everything
//   before `now` on today.
// - "Respecting each day's capacity": the hours of other sessions on the
//   target day plus this session must stay within
//   min(maxHoursPerDay, usable free hours) for that day.
// - Times stay on the 15-minute grid; the session keeps its duration and id.

import { addDays } from "@/lib/dates";
import { effectiveDeliverableForStep, needsDateIds } from "./allocate";
import {
  effectiveTimetable,
  freeBlocksForDay,
  usableMinutes,
  type Interval,
} from "./freeTime";
import { floorTo15, fromMinutes, roundUpTo15, toMinutes } from "./time";
import type {
  ScheduleDeliverable,
  ScheduleStep,
  Session,
  TimetableData,
  YMD,
} from "./types";

export type MoveResult = { session: Session } | { error: "no-free-time" };

export interface MoveInput {
  stepId: string;
  session: Session;
  steps: ScheduleStep[];
  deliverables: ScheduleDeliverable[];
  timetable: TimetableData | null;
  today: YMD;
  now: string;
  bufferDays?: number;
}

export function moveSession(input: MoveInput): MoveResult {
  const step = input.steps.find((s) => s.id === input.stepId);
  if (!step) return { error: "no-free-time" };

  const needsDateSet = new Set(needsDateIds(input.deliverables));
  const target = effectiveDeliverableForStep(
    step,
    input.deliverables,
    input.today,
    needsDateSet,
  );
  // No confirmed deliverable => no deadline to move within.
  if (!target || target.due_date === null) return { error: "no-free-time" };

  const bufferDays = Math.max(0, Math.round(input.bufferDays ?? 1));
  const rawLastWorking = addDays(target.due_date, -bufferDays);
  const lastWorking = rawLastWorking < input.today ? input.today : rawLastWorking;

  const duration = roundUpTo15(
    toMinutes(input.session.end) - toMinutes(input.session.start),
  );
  if (duration <= 0) return { error: "no-free-time" };

  const et = effectiveTimetable(input.timetable);

  // All other sessions of the plan occupy time.
  const othersByDate = new Map<YMD, Interval[]>();
  const hoursByDate = new Map<YMD, number>();
  for (const s of input.steps) {
    for (const other of s.sessions) {
      if (other.id === input.session.id) continue;
      const interval: Interval = {
        start: toMinutes(other.start),
        end: toMinutes(other.end),
      };
      const list = othersByDate.get(other.date) ?? [];
      list.push(interval);
      othersByDate.set(other.date, list);
      hoursByDate.set(
        other.date,
        (hoursByDate.get(other.date) ?? 0) +
          (toMinutes(other.end) - toMinutes(other.start)) / 60,
      );
    }
  }

  const afterEnd = roundUpTo15(toMinutes(input.session.end));
  const startDay = input.session.date < input.today ? input.today : input.session.date;

  for (let day = startDay; day <= lastWorking; day = addDays(day, 1)) {
    const blocks = freeBlocksForDay(et, day, {
      nowMinutes: day === input.today ? toMinutes(input.now) : undefined,
      reserved: othersByDate.get(day) ?? [],
    });

    // Capacity check for this day.
    const capacityHours = Math.min(et.maxHoursFor(day), usableMinutes(blocks) / 60);
    if ((hoursByDate.get(day) ?? 0) + duration / 60 > capacityHours + 1e-9) {
      continue; // day is full — try the next day
    }

    // Snap blocks to the 15-minute grid and find the first slot that fits.
    for (const block of blocks) {
      const blockStart = roundUpTo15(block.start);
      const blockEnd = floorTo15(block.end);
      let from = blockStart;
      if (day === input.session.date) {
        from = Math.max(from, afterEnd); // must be after the current end
      }
      if (blockEnd - from >= duration) {
        return {
          session: {
            ...input.session,
            date: day,
            start: fromMinutes(from),
            end: fromMinutes(from + duration),
          },
        };
      }
    }
  }

  return { error: "no-free-time" };
}
