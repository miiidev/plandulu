// Today Command Deck logic (pure, no React, no I/O, no `new Date()` —
// every function takes plain "YYYY-MM-DD" strings so tests are 100%
// deterministic).
//
// Powers the Now screen's Command Deck: deadlines radar, study momentum &
// streak, overdue/unscheduled catch-up summary, tomorrow preview, and the
// "+ Work ahead" free-gap pull. Everything derives from existing
// PlanData[] + TimetableData — zero new stored shapes.

import { addDays, daysBetween, weekday } from "@/lib/dates";
import { assignPlanColors } from "@/lib/courseColors";
import { isStepFinished } from "@/lib/schedule/allocate";
import { planShortLabel } from "@/lib/schedule/multiPlan";
import { collectDayBlocks, hhmmToMinutes, type PlanTag } from "@/lib/nowView";
import type {
  CourseColorKey,
  PlanData,
  TimetableData,
  YMD,
} from "@/lib/schedule/types";

/** Minimal plan shape the deck needs (matches NowPlanDoc / WeekPlanDoc). */
export interface DeckPlan {
  id: string;
  title: string;
  data: PlanData;
}

// ---------------------------------------------------------------------------
// 1.1 Upcoming deadlines radar
// ---------------------------------------------------------------------------

export interface DeadlineRadarItem {
  planId: string;
  planTitle: string;
  courseTag: string;
  courseColor?: CourseColorKey;
  deliverableId: string;
  deliverableName: string;
  dueDate: YMD;
  /** Negative when overdue. */
  daysLeft: number;
  weightPercent: number | null;
  doneSteps: number;
  totalSteps: number;
}

/**
 * Deliverables with a due date across all plans, skipping ones that are
 * already 100% done (all linked steps finished — unless they have no
 * linked steps at all). Sorted by due date ascending (overdue first) and
 * sliced to `limit`.
 */
export function upcomingDeadlines(
  plans: DeckPlan[],
  today: YMD,
  limit = 4,
): DeadlineRadarItem[] {
  const colors = assignPlanColors(plans);
  const items: DeadlineRadarItem[] = [];
  for (const plan of plans) {
    const courseTag = planShortLabel(plan.title, plan.data);
    const courseColor = colors.get(plan.id);
    for (const d of plan.data.deliverables) {
      if (d.due_date === null) continue;
      const linked = plan.data.steps.filter((s) => s.deliverable_id === d.id);
      const totalSteps = linked.length;
      const doneSteps = linked.filter(isStepFinished).length;
      // Fully-finished deliverables (with at least one linked step) are
      // off the radar.
      if (totalSteps > 0 && doneSteps >= totalSteps) continue;
      items.push({
        planId: plan.id,
        planTitle: plan.title,
        courseTag,
        ...(courseColor ? { courseColor } : {}),
        deliverableId: d.id,
        deliverableName: d.name,
        dueDate: d.due_date,
        daysLeft: daysBetween(today, d.due_date),
        weightPercent: d.weight_percent,
        doneSteps,
        totalSteps,
      });
    }
  }
  items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return items.slice(0, limit);
}

// ---------------------------------------------------------------------------
// 1.2 Study momentum & streak
// ---------------------------------------------------------------------------

export interface StudyMomentum {
  /** Minutes of DONE sessions today. */
  todayDoneMin: number;
  /** Minutes of ALL sessions scheduled today (done or not). */
  todayTotalMin: number;
  /** Sessions with any date in today's Mon–Sun week that are done. */
  weekDoneCount: number;
  /** Sessions with any date in today's Mon–Sun week. */
  weekTotalCount: number;
  /**
   * Consecutive calendar days ending today (or yesterday when nothing is
   * ticked yet today, so the streak survives the morning) with at least
   * one done session.
   */
  streakDays: number;
  /** True when at least one session today is done. */
  studiedToday: boolean;
}

/** Real study stats from existing sessions — zero fake data. */
export function studyMomentum(plans: DeckPlan[], today: YMD): StudyMomentum {
  const weekStart = addDays(today, -weekday(today));
  const weekEnd = addDays(weekStart, 6);

  let todayDoneMin = 0;
  let todayTotalMin = 0;
  let weekDoneCount = 0;
  let weekTotalCount = 0;
  const doneDates = new Set<YMD>();
  let studiedToday = false;

  for (const plan of plans) {
    for (const step of plan.data.steps) {
      for (const session of step.sessions) {
        const dur = hhmmToMinutes(session.end) - hhmmToMinutes(session.start);
        if (session.date === today) {
          todayTotalMin += dur;
          if (session.done) {
            todayDoneMin += dur;
            studiedToday = true;
          }
        }
        if (session.date >= weekStart && session.date <= weekEnd) {
          weekTotalCount += 1;
          if (session.done) weekDoneCount += 1;
        }
        if (session.done) doneDates.add(session.date);
      }
    }
  }

  // Streak: consecutive done-days ending today — or yesterday when the
  // student hasn't ticked anything yet today (9am grace).
  let streakDays = 0;
  let cursor = doneDates.has(today) ? today : addDays(today, -1);
  while (doneDates.has(cursor)) {
    streakDays += 1;
    cursor = addDays(cursor, -1);
  }

  return {
    todayDoneMin,
    todayTotalMin,
    weekDoneCount,
    weekTotalCount,
    streakDays,
    studiedToday,
  };
}

// ---------------------------------------------------------------------------
// 1.3 Catch-up summary (overdue + unscheduled)
// ---------------------------------------------------------------------------

export interface CatchUpSummary {
  /** Not-done sessions scheduled before today. */
  overdueSessions: number;
  /** Total unscheduled step hours across plans (1 decimal). */
  unscheduledHours: number;
  hasCatchUp: boolean;
}

export function catchUpSummary(plans: DeckPlan[], today: YMD): CatchUpSummary {
  let overdueSessions = 0;
  let unscheduledTotal = 0;
  for (const plan of plans) {
    for (const step of plan.data.steps) {
      unscheduledTotal += step.unscheduled_hours;
      for (const session of step.sessions) {
        if (!session.done && session.date < today) overdueSessions += 1;
      }
    }
  }
  const unscheduledHours = Math.round(unscheduledTotal * 10) / 10;
  return {
    overdueSessions,
    unscheduledHours,
    hasCatchUp: overdueSessions > 0 || unscheduledHours > 0,
  };
}

// ---------------------------------------------------------------------------
// 1.4 Tomorrow at a glance
// ---------------------------------------------------------------------------

export interface TomorrowSessionPeek {
  id: string;
  title: string;
  start: string;
  end: string;
  courseTag: string;
  courseColor?: CourseColorKey;
}

export interface TomorrowPreview {
  date: YMD;
  classCount: number;
  sessionCount: number;
  studyMinutes: number;
  firstClass: {
    title: string;
    start: string;
    end: string;
    courseColor?: CourseColorKey;
  } | null;
  topSessions: TomorrowSessionPeek[];
}

/** Tomorrow's shape: deduplicated shared classes + per-plan sessions. */
export function tomorrowPreview(
  plans: DeckPlan[],
  timetable: TimetableData | null,
  today: YMD,
): TomorrowPreview {
  const tomorrow = addDays(today, 1);
  const dow = weekday(tomorrow);
  const colors = assignPlanColors(plans);

  // Shared timetable classes/busy once, then each plan's own sessions
  // (mirrors mergeDayTimelines' dedup discipline).
  const blocks = [
    ...collectDayBlocks({
      steps: [],
      timetable,
      date: tomorrow,
      dayOfWeek: dow,
    }),
  ];
  for (const plan of plans) {
    const tag: PlanTag = {
      id: plan.id,
      label: planShortLabel(plan.title, plan.data),
      variant: "tinted",
      ...(colors.get(plan.id) ? { color: colors.get(plan.id) } : {}),
    };
    blocks.push(
      ...collectDayBlocks({
        steps: plan.data.steps,
        timetable: null,
        date: tomorrow,
        dayOfWeek: dow,
        plan: tag,
      }),
    );
  }
  blocks.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const classes = blocks.filter((b) => b.kind === "class");
  const sessions = blocks.filter((b) => b.kind === "session");
  const studyMinutes = sessions.reduce(
    (sum, b) => sum + (b.endMin - b.startMin),
    0,
  );
  const firstClassBlock = classes[0] ?? null;

  return {
    date: tomorrow,
    classCount: classes.length,
    sessionCount: sessions.length,
    studyMinutes,
    firstClass: firstClassBlock
      ? {
          title: firstClassBlock.title,
          start: firstClassBlock.start,
          end: firstClassBlock.end,
          ...(firstClassBlock.courseColor
            ? { courseColor: firstClassBlock.courseColor }
            : {}),
        }
      : null,
    topSessions: sessions.slice(0, 2).map((b) => ({
      id: b.id,
      title: b.title,
      start: b.start,
      end: b.end,
      courseTag: b.courseTag ?? "",
      ...(b.courseColor ? { courseColor: b.courseColor } : {}),
    })),
  };
}

// ---------------------------------------------------------------------------
// 1.5 "+ Work ahead": pull a future session into a free gap
// ---------------------------------------------------------------------------

export interface WorkAheadCandidate {
  planId: string;
  stepId: string;
  sessionId: string;
  title: string;
  courseTag: string;
  courseColor?: CourseColorKey;
  originalDate: YMD;
  originalStart: string;
  originalEnd: string;
  durationMin: number;
  targetStart: number;
  targetEnd: number;
}

/**
 * The earliest upcoming not-done session (strictly after `today`) whose
 * duration fits inside `gap` (>= 45 minutes), preferring the nearest date
 * and earliest start. `targetStart` snaps to the gap's start rounded up to
 * the next 15 minutes; `targetEnd = targetStart + duration` must stay
 * inside the gap. Returns null when nothing fits.
 */
export function findWorkAheadCandidate(
  plans: DeckPlan[],
  today: YMD,
  gap: { startMin: number; endMin: number },
): WorkAheadCandidate | null {
  const gapMinutes = gap.endMin - gap.startMin;
  if (gapMinutes < 45) return null;
  const targetStart = Math.ceil(gap.startMin / 15) * 15;
  if (gap.endMin - targetStart < 45) return null;

  const colors = assignPlanColors(plans);
  const candidates: Array<
    WorkAheadCandidate & { sortDate: YMD; sortStart: number }
  > = [];
  for (const plan of plans) {
    const courseTag = planShortLabel(plan.title, plan.data);
    const courseColor = colors.get(plan.id);
    for (const step of plan.data.steps) {
      for (const session of step.sessions) {
        if (session.done || session.date <= today) continue;
        const durationMin =
          hhmmToMinutes(session.end) - hhmmToMinutes(session.start);
        const targetEnd = targetStart + durationMin;
        if (targetEnd > gap.endMin) continue;
        candidates.push({
          planId: plan.id,
          stepId: step.id,
          sessionId: session.id,
          title: step.title,
          courseTag,
          ...(courseColor ? { courseColor } : {}),
          originalDate: session.date,
          originalStart: session.start,
          originalEnd: session.end,
          durationMin,
          targetStart,
          targetEnd,
          sortDate: session.date,
          sortStart: hhmmToMinutes(session.start),
        });
      }
    }
  }
  candidates.sort(
    (a, b) => a.sortDate.localeCompare(b.sortDate) || a.sortStart - b.sortStart,
  );
  const [best] = candidates;
  if (!best) return null;
  return {
    planId: best.planId,
    stepId: best.stepId,
    sessionId: best.sessionId,
    title: best.title,
    courseTag: best.courseTag,
    ...(best.courseColor ? { courseColor: best.courseColor } : {}),
    originalDate: best.originalDate,
    originalStart: best.originalStart,
    originalEnd: best.originalEnd,
    durationMin: best.durationMin,
    targetStart: best.targetStart,
    targetEnd: best.targetEnd,
  };
}

// ---------------------------------------------------------------------------
// 1.6 Immutable single-session move
// ---------------------------------------------------------------------------

/**
 * Pure immutable transform: move ONE session to a new date/time slot,
 * keeping every other step/session (and the session's done flag) intact.
 */
export function pullSessionIntoGap(
  planData: PlanData,
  stepId: string,
  sessionId: string,
  targetDate: YMD,
  targetStart: string,
  targetEnd: string,
): PlanData {
  return {
    ...planData,
    steps: planData.steps.map((step) =>
      step.id !== stepId
        ? step
        : {
            ...step,
            sessions: step.sessions.map((session) =>
              session.id !== sessionId
                ? session
                : {
                    ...session,
                    date: targetDate,
                    start: targetStart,
                    end: targetEnd,
                  },
            ),
          },
    ),
  };
}
