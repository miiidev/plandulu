// Pure view logic for the Week canvas (no React, no I/O, unit tested).
//
// Builds any week (Monday start, 7 days, shifted by optional `weekOffset` in
// whole weeks) as per-day block lists sharing one hour-aligned time window,
// attaches deliverable deadline badges to their exact due dates, promotes
// today's next-up hero (only when today falls in the visible week), and
// counts weekend/later work.

import { addDays, weekday } from "@/lib/dates";
import {
  DAY_END_MIN,
  DAY_START_MIN,
  collectDayBlocks,
  promoteHero,
  type TimelineBlock,
} from "@/lib/nowView";
import type {
  CourseColorKey,
  PlanData,
  TimetableData,
  YMD,
} from "@/lib/schedule/types";

export const WEEK_DAYS = 7;

export interface DayDeadline {
  planId: string;
  courseTag: string;
  courseColor?: CourseColorKey;
  deliverableId: string;
  deliverableName: string;
}

export interface WeekDay {
  date: YMD;
  isToday: boolean;
  blocks: TimelineBlock[];
  /** Deliverables due on this exact date across visible plans. */
  deadlines: DayDeadline[];
}

export interface WeekViewData {
  /** Monday of the displayed week. */
  weekStart: YMD;
  /** True when the displayed week contains `today`. */
  isCurrentWeek: boolean;
  days: WeekDay[];
  /** Today's next-up session (also present in today's blocks when visible). */
  hero: TimelineBlock | null;
  windowStart: number;
  windowEnd: number;
  /** Not-done sessions on Saturday or Sunday of the displayed week. */
  weekendCount: number;
  /** Not-done sessions strictly after the displayed week's Sunday. */
  laterCount: number;
  totalSessions: number;
  doneSessions: number;
}

const floorHour = (m: number) => Math.floor(m / 60) * 60;
const ceilHour = (m: number) => Math.ceil(m / 60) * 60;

export function weekView(args: {
  plans: Array<{
    id: string;
    data: PlanData;
    label: string;
    variant: "tinted" | "outlined";
    color?: CourseColorKey;
  }>;
  timetable: TimetableData | null;
  today: YMD;
  nowMin: number;
  /** Whole-week shift from the week containing `today` (0 = this week, +1 = next). */
  weekOffset?: number;
}): WeekViewData {
  const { plans, timetable, today, nowMin, weekOffset = 0 } = args;
  const currentMonday = addDays(today, -weekday(today));
  const weekStart = addDays(currentMonday, weekOffset * 7);

  // Index deliverable deadlines by YYYY-MM-DD so each day knows what's due.
  const deadlinesByDate = new Map<YMD, DayDeadline[]>();
  for (const plan of plans) {
    for (const d of plan.data.deliverables) {
      if (!d.due_date) continue;
      const list = deadlinesByDate.get(d.due_date) ?? [];
      list.push({
        planId: plan.id,
        courseTag: plan.label,
        courseColor: plan.color,
        deliverableId: d.id,
        deliverableName: d.name,
      });
      deadlinesByDate.set(d.due_date, list);
    }
  }

  const days: WeekDay[] = [];
  for (let i = 0; i < WEEK_DAYS; i++) {
    const date = addDays(weekStart, i);
    const blocks: TimelineBlock[] = [];
    // Collect shared timetable classes & busy blocks ONCE per day.
    blocks.push(
      ...collectDayBlocks({
        steps: [],
        timetable,
        date,
        dayOfWeek: i,
      }),
    );
    for (const plan of plans) {
      blocks.push(
        ...collectDayBlocks({
          steps: plan.data.steps,
          timetable: null,
          date,
          dayOfWeek: i,
          plan: {
            id: plan.id,
            label: plan.label,
            variant: plan.variant,
            color: plan.color,
          },
        }),
      );
    }
    blocks.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    days.push({
      date,
      isToday: date === today,
      blocks,
      deadlines: deadlinesByDate.get(date) ?? [],
    });
  }

  // Hero exists only on today (when today is inside the displayed week).
  const todayDay = days.find((d) => d.isToday);
  const hero = promoteHero(todayDay?.blocks ?? [], nowMin);

  let windowStart = DAY_START_MIN;
  let windowEnd = DAY_END_MIN;
  for (const day of days) {
    for (const b of day.blocks) {
      windowStart = Math.min(windowStart, b.startMin);
      windowEnd = Math.max(windowEnd, b.endMin);
    }
  }
  windowStart = floorHour(windowStart);
  windowEnd = Math.max(ceilHour(windowEnd), windowStart + 60);

  const weekEnd = days[days.length - 1].date;
  const satDate = days[WEEK_DAYS - 2].date;
  let weekendCount = 0;
  let laterCount = 0;
  let totalSessions = 0;
  let doneSessions = 0;
  for (const plan of plans) {
    for (const step of plan.data.steps) {
      for (const session of step.sessions) {
        totalSessions += 1;
        if (session.done) {
          doneSessions += 1;
          continue;
        }
        if (session.date > weekEnd) laterCount += 1;
        else if (session.date >= satDate && session.date <= weekEnd) {
          weekendCount += 1;
        }
      }
    }
  }

  return {
    weekStart,
    isCurrentWeek: weekOffset === 0,
    days,
    hero,
    windowStart,
    windowEnd,
    weekendCount,
    laterCount,
    totalSessions,
    doneSessions,
  };
}
