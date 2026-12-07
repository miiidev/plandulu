"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  Play,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  COURSE_COLORS,
  assignPlanColors,
  classColorKeyFor,
  getCourseColor,
  type CourseColorToken,
} from "@/lib/courseColors";
import { formatHhmm, formatYMD } from "@/lib/dates";
import { moveSession } from "@/lib/schedule/move";
import { replanAllPlans, planShortLabel } from "@/lib/schedule/multiPlan";
import type {
  Busy,
  CourseColorKey,
  Deliverable,
  PlanData,
  TimetableData,
} from "@/lib/schedule/types";
import {
  formatGapMinutes,
  freeGaps,
  hhmmToMinutes,
  type FreeGap,
  type TimelineBlock,
} from "@/lib/nowView";
import {
  weekView,
  type DayDeadline,
  type WeekDay,
  type WeekViewData,
} from "@/lib/weekView";
import { createClient } from "@/lib/supabase/client";
import { loadAllPlans, updatePlan } from "@/lib/storage/planRepo";
import { loadTimetable, saveTimetable } from "@/lib/storage/timetableRepo";
import { useRevalidateOnForeground } from "@/lib/useRevalidateOnForeground";
import { defaultTimetable } from "@/lib/timetableValidation";
import { runOptimistic } from "@/lib/storage/optimistic";
import { downloadPlanIcs } from "@/lib/calendar/ics";
import { overloadFromSteps, progressByDeliverable } from "@/lib/planView";
import { saveFocusState, type FocusState } from "@/lib/focusTimer";
import {
  loadUserPrefs,
  updateUserPrefs,
  type UserPrefs,
} from "@/lib/userPrefs";
import { markOnboardingInteracted } from "@/lib/onboarding";
import GettingStartedCard from "../getting-started-card";
import { QuickGuideTrigger } from "../quick-guide-sheet";
import StepSheet from "../step-sheet";
import ProgressBar from "../progress-bar";
import SegmentedControl from "../segmented-control";
import BusyBlockSheet from "./busy-block-sheet";
import ScheduleItemModal, {
  type SelectedGridItem,
  type SelectedSessionMeta,
} from "./schedule-item-modal";

// The Week calendar (Figma R3 / F1 / T1 / D1 + multi-plan anti-clutter suite):
// - Restrained per-plan course colors: 3px colored left accent bar + soft tint
//   on planned sessions; fixed classes stay calm flat lavender; Next Up stays
//   solid primary with a course dot.
// - Focus-filter pills dim non-selected plans to ~22% opacity instead of hiding
//   them so occupied slots still make visual sense.
// - Week navigation (< Prev / Today / Next >) + deadline day badges.
// - 1-tap "Dim classes" toggle + mobile "Week | 3-Day" focus toggle.
// - ProReg-style 6px visual breathing gap between consecutive subjects.

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOLD_MS = 450;
const MOVE_TOLERANCE = 8;

function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
}

function nowHhmmInMalaysia(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

const minuteToHhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function compactHour(m: number, long = false): string {
  const h = Math.floor(m / 60);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (long) return `${h12} ${h < 12 ? "AM" : "PM"}`;
  return `${h12}${h < 12 ? "a" : "p"}`;
}

function compactBlockTime(
  start: string,
  end: string,
  withSuffix = false,
): string {
  const fmt = (hhmm: string) => {
    const [hStr, mStr] = hhmm.split(":");
    const h = Number(hStr);
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${mStr}`;
  };
  const endHour = Number(end.split(":")[0]);
  const suffix = withSuffix ? (endHour < 12 ? " am" : " pm") : "";
  return `${fmt(start)}–${fmt(end)}${suffix}`;
}

export interface WeekPlanDoc {
  id: string;
  title: string;
  data: PlanData;
}

type InspectorLaterItem =
  | {
      kind: "gap";
      id: string;
      startMin: number;
      gap: FreeGap;
      nextIsClass: boolean;
    }
  | { kind: "block"; id: string; startMin: number; block: TimelineBlock };

export default function WeekView({
  plans: initialPlans,
  timetable,
}: {
  plans: WeekPlanDoc[];
  timetable: TimetableData | null;
}) {
  const [docs, setDocs] = useState(initialPlans);
  // 1.5: the timetable becomes local state so "+ Busy" can add a one-off
  // block (saved) and re-plan all plans in one step.
  const [tt, setTt] = useState(timetable);
  const [busySheetOpen, setBusySheetOpen] = useState(false);
  // 2.3: remembered local prefs (span / dim classes / grid density) —
  // loaded after mount, persisted on change.
  const [density, setDensity] = useState<UserPrefs["weekDensity"]>("compact");
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  // Focused plan id for "dim others" filtering ("all" = all crisp).
  const [filter, setFilter] = useState<"all" | string>("all");
  const [weekOffset, setWeekOffset] = useState(0);
  // 2.4: last navigation direction — drives the directional slide of the
  // day-columns container so week/day stepping has spatial continuity.
  const [slideDir, setSlideDir] = useState<"next" | "prev" | null>(null);
  const [dimClasses, setDimClasses] = useState(false);
  // Mobile-only density switch: 7-day overview vs spacious 3-day focus view.
  const [mobileSpan, setMobileSpan] = useState<"week" | "3day">("week");
  const [threeDayStart, setThreeDayStart] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [clock, setClock] = useState<{ today: string; now: string } | null>(
    null,
  );
  const [sheetTarget, setSheetTarget] = useState<{
    planId: string;
    deliverableId: string;
  } | null>(null);
  const [selectedItem, setSelectedItem] = useState<SelectedGridItem | null>(
    null,
  );
  const router = useRouter();

  // 1.7: returning to the foreground silently refetches plans + timetable
  // (the PWA may have sat in the background while data changed elsewhere);
  // skipped while a save/re-plan is in flight. Errors are swallowed by the
  // hook, so a failed fetch just keeps the current view.
  useRevalidateOnForeground(async () => {
    if (busy) return;
    const supabase = createClient();
    const [freshPlans, freshTimetable] = await Promise.all([
      loadAllPlans(supabase).catch(() => null),
      loadTimetable(supabase).catch(() => null),
    ]);
    if (freshPlans) setDocs(freshPlans);
    if (freshTimetable) setTt(freshTimetable);
  });

  useEffect(() => {
    void Promise.resolve().then(() => {
      setClock({ today: todayInMalaysia(), now: nowHhmmInMalaysia() });
      // 2.3: restore the remembered Week preferences.
      const prefs = loadUserPrefs();
      setMobileSpan(prefs.weekMobileSpan);
      setDimClasses(prefs.weekDimClasses);
      setDensity(prefs.weekDensity);
      setPrefsLoaded(true);
    });
    const timer = setInterval(() => {
      setClock({ today: todayInMalaysia(), now: nowHhmmInMalaysia() });
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  // 2.3: persist the remembered preferences whenever they change (after
  // the initial restore, so we never overwrite stored prefs with defaults).
  useEffect(() => {
    if (!prefsLoaded) return;
    void Promise.resolve().then(() =>
      updateUserPrefs({
        weekMobileSpan: mobileSpan,
        weekDimClasses: dimClasses,
        weekDensity: density,
      }),
    );
  }, [prefsLoaded, mobileSpan, dimClasses, density]);

  /** 2.3: the default focus cadence from local preferences. */
  const defaultFocusPreset = useMemo(
    () => loadUserPrefs().defaultFocusPreset,
    [],
  );

  // Deterministic course color assignment for every plan (respects user's PlanData.color).
  const colorMap = useMemo(() => assignPlanColors(docs), [docs]);

  const planTags = useMemo(
    () =>
      docs.map((p, i) => {
        const colorKey = colorMap.get(p.id) ?? "indigo";
        // 2.2: the student's custom short label wins over the course code.
        const label = planShortLabel(p.title, p.data);
        return {
          id: p.id,
          label,
          shortTag: label.split(/\s+/)[0] ?? label,
          variant: (i % 2 === 0 ? "tinted" : "outlined") as
            "tinted" | "outlined",
          color: colorKey,
          token: getCourseColor(colorKey),
        };
      }),
    [docs, colorMap],
  );

  // Always render ALL plans on the grid so occupied slots stay honest;
  // selecting a course pill dims other plans instead of hiding them.
  const week = useMemo<WeekViewData | null>(() => {
    if (!clock) return null;
    return weekView({
      plans: docs.map((p) => {
        const tag = planTags.find((t) => t.id === p.id)!;
        return {
          id: p.id,
          data: p.data,
          label: tag.shortTag,
          variant: tag.variant,
          color: tag.color,
        };
      }),
      timetable: tt,
      today: clock.today,
      nowMin: hhmmToMinutes(clock.now),
      weekOffset,
    });
  }, [clock, docs, planTags, tt, weekOffset]);

  // Also compute today's live week (when user browses another week, the
  // desktop right inspector still reflects Today accurately).
  const currentWeek = useMemo<WeekViewData | null>(() => {
    if (!clock) return null;
    if (weekOffset === 0) return week;
    return weekView({
      plans: docs.map((p) => {
        const tag = planTags.find((t) => t.id === p.id)!;
        return {
          id: p.id,
          data: p.data,
          label: tag.shortTag,
          variant: tag.variant,
          color: tag.color,
        };
      }),
      timetable: tt,
      today: clock.today,
      nowMin: hhmmToMinutes(clock.now),
      weekOffset: 0,
    });
  }, [clock, docs, planTags, tt, weekOffset, week]);

  const focusedPlanId = filter === "all" ? null : filter;
  const scopedPlans = useMemo(
    () => (focusedPlanId ? docs.filter((p) => p.id === focusedPlanId) : docs),
    [docs, focusedPlanId],
  );

  const weekStats = useMemo(() => {
    let weekRemainingMin = 0;
    if (week) {
      for (const day of week.days) {
        for (const b of day.blocks) {
          if (b.kind !== "session" && b.kind !== "hero") continue;
          if (focusedPlanId && b.planId !== focusedPlanId) continue;
          weekRemainingMin += Math.max(0, b.endMin - b.startMin);
        }
      }
    }
    let doneHours = 0;
    let totalHours = 0;
    let doneSessions = 0;
    let totalSessions = 0;
    for (const p of scopedPlans) {
      for (const step of p.data.steps) {
        for (const s of step.sessions) {
          totalSessions += 1;
          const hrs =
            Math.max(0, hhmmToMinutes(s.end) - hhmmToMinutes(s.start)) / 60;
          totalHours += hrs;
          if (s.done) {
            doneHours += hrs;
            doneSessions += 1;
          }
        }
      }
    }
    const nearestDue =
      scopedPlans
        .flatMap((p) => p.data.deliverables.map((d) => d.due_date))
        .filter((d): d is string => d !== null)
        .sort()[0] ?? null;

    return {
      remainingHours: Math.round((weekRemainingMin / 60) * 10) / 10,
      doneHours: Math.round(doneHours * 10) / 10,
      totalHours: Math.round(totalHours * 10) / 10,
      doneSessions,
      totalSessions,
      nearestDue,
    };
  }, [week, scopedPlans, focusedPlanId]);

  // Visible deadlines in the currently displayed week (filtered when focused).
  const weekDeadlines = useMemo(() => {
    if (!week) return [];
    const list: Array<DayDeadline & { date: string }> = [];
    for (const d of week.days) {
      for (const dl of d.deadlines) {
        if (focusedPlanId && dl.planId !== focusedPlanId) continue;
        list.push({ ...dl, date: d.date });
      }
    }
    return list;
  }, [week, focusedPlanId]);

  // Mobile 3-day slice bounds (defaults to starting at today when on current week).
  const resolvedThreeDayStart = useMemo(() => {
    if (threeDayStart !== null) return Math.min(4, Math.max(0, threeDayStart));
    const idx = week?.days.findIndex((d) => d.isToday) ?? -1;
    if (idx >= 0) return Math.min(4, idx);
    return 0;
  }, [threeDayStart, week]);

  const applyToPlan = useCallback(
    async (
      planId: string,
      data: PlanData,
      revertTo: PlanData,
      message?: string,
    ) => {
      setNote(message ?? null);
      setBusy(true);
      await runOptimistic<PlanData>({
        apply: (next) =>
          setDocs((prev) =>
            prev.map((p) => (p.id === planId ? { ...p, data: next } : p)),
          ),
        revert: () =>
          setDocs((prev) =>
            prev.map((p) => (p.id === planId ? { ...p, data: revertTo } : p)),
          ),
        setNote,
        run: {
          next: data,
          previous: revertTo,
          persist: (d) => updatePlan(createClient(), planId, d),
        },
      });
      setBusy(false);
    },
    [],
  );

  // 3.2: opening a schedule block modal completes the third onboarding
  // milestone (same as ticking a session).
  const selectItem = useCallback((item: SelectedGridItem) => {
    markOnboardingInteracted();
    setSelectedItem(item);
  }, []);

  const toggleBlock = useCallback(
    (block: TimelineBlock) => {
      if (busy || !block.stepId || !block.planId) return;
      const plan = docs.find((p) => p.id === block.planId);
      if (!plan) return;
      const nextDone = block.kind !== "done";
      const before = plan.data;
      const steps = plan.data.steps.map((s) =>
        s.id === block.stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) =>
                x.id === block.id ? { ...x, done: !x.done } : x,
              ),
            }
          : s,
      );
      const next: PlanData = { ...before, steps };
      // 1.5: actionable Undo reverts the owning plan back to `before`.
      if (nextDone) {
        toast.success(`Done: ${block.title}`, {
          action: {
            label: "Undo",
            onClick: () => void applyToPlan(block.planId!, before, next),
          },
        });
      }
      // 3.2: ticking a session completes the third onboarding milestone.
      markOnboardingInteracted();
      void applyToPlan(block.planId, next, before);
    },
    [docs, busy, applyToPlan],
  );

  const toggleSheetStep = useCallback(
    (stepId: string) => {
      if (!sheetTarget || busy) return;
      const plan = docs.find((p) => p.id === sheetTarget.planId);
      if (!plan) return;
      const steps = plan.data.steps.map((s) => {
        if (s.id !== stepId) return s;
        const allDone =
          s.sessions.length > 0 ? s.sessions.every((x) => x.done) : s.done;
        const nextDone = !allDone;
        return {
          ...s,
          done: nextDone,
          sessions: s.sessions.map((x) => ({ ...x, done: nextDone })),
        };
      });
      void applyToPlan(plan.id, { ...plan.data, steps }, plan.data);
    },
    [sheetTarget, busy, docs, applyToPlan],
  );

  const moveBlock = useCallback(
    (block: TimelineBlock) => {
      if (busy || !block.stepId || !block.planId || !clock) return;
      setClock({ today: todayInMalaysia(), now: nowHhmmInMalaysia() });
      const plan = docs.find((p) => p.id === block.planId);
      const step = plan?.data.steps.find((s) => s.id === block.stepId);
      const session = step?.sessions.find((x) => x.id === block.id);
      if (!plan || !step || !session) return;
      const before = plan.data;
      const moved = moveSession({
        stepId: block.stepId,
        session,
        steps: plan.data.steps,
        deliverables: plan.data.deliverables,
        timetable: tt,
        today: clock.today,
        now: clock.now,
        bufferDays: plan.data.settings.bufferDays,
      });
      if ("error" in moved) {
        setNote("No free time before the deadline.");
        return;
      }
      const steps = plan.data.steps.map((s) =>
        s.id === block.stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) =>
                x.id === block.id ? moved.session : x,
              ),
            }
          : s,
      );
      const next: PlanData = { ...before, steps };
      toast.success(
        `Moved to ${formatYMD(moved.session.date)} ${formatHhmm(moved.session.start)}.`,
        {
          action: {
            label: "Undo",
            onClick: () => void applyToPlan(block.planId!, before, next),
          },
        },
      );
      void applyToPlan(block.planId, next, before);
    },
    [docs, clock, busy, tt, applyToPlan],
  );

  const handleReplanAll = useCallback(() => {
    if (busy || !clock || docs.length === 0) return;
    const fresh = { today: todayInMalaysia(), now: nowHhmmInMalaysia() };
    setClock(fresh);
    const result = replanAllPlans({
      plans: docs,
      timetable: tt,
      today: fresh.today,
      now: fresh.now,
    });
    setDocs((prev) =>
      prev.map((p) => {
        const replanned = result.plans.find((r) => r.id === p.id);
        return replanned ? { ...p, data: replanned.data } : p;
      }),
    );
    setBusy(true);
    const supabase = createClient();
    Promise.all(result.plans.map((r) => updatePlan(supabase, r.id, r.data)))
      .then(() => toast.success("Week re-planned with zero overlapping slots."))
      .catch(() =>
        setNote("Could not save the re-plan. Check your connection."),
      )
      .finally(() => setBusy(false));
  }, [busy, clock, docs, tt]);

  // 1.5: "+ Busy" — add a one-off busy block, save the timetable, and
  // re-plan every plan around it in one step (reverts both on failure).
  async function addBusyBlock(block: Busy) {
    if (!clock || busy) return;
    setBusy(true);
    setNote(null);
    const nextTt: TimetableData = {
      ...(tt ?? defaultTimetable()),
      busy: [...(tt?.busy ?? []), block],
    };
    const revertTt = tt;
    setTt(nextTt);
    try {
      await saveTimetable(createClient(), nextTt);
      const result = replanAllPlans({
        plans: docs,
        timetable: nextTt,
        today: clock.today,
        now: clock.now,
      });
      setDocs((prev) =>
        prev.map((p) => {
          const replanned = result.plans.find((r) => r.id === p.id);
          return replanned ? { ...p, data: replanned.data } : p;
        }),
      );
      const supabase = createClient();
      await Promise.all(
        result.plans.map((r) => updatePlan(supabase, r.id, r.data)),
      );
      const lostHours = result.plans.reduce(
        (sum, r) =>
          sum + r.data.steps.reduce((s, st) => s + st.unscheduled_hours, 0),
        0,
      );
      setNote(
        lostHours > 0
          ? `Busy block added. ${Math.round(lostHours * 10) / 10}h did not fit — check Plan details.`
          : null,
      );
      toast.success(
        lostHours > 0
          ? `Busy block added (${Math.round(lostHours * 10) / 10}h short)`
          : "Busy block added and plans re-planned.",
      );
    } catch {
      setTt(revertTt);
      setNote("Could not add the busy block. Check your connection.");
    }
    setBusy(false);
  }

  const weekTitle = week
    ? `Week of ${formatYMD(week.weekStart).replace(/^[A-Za-z]+ /, "")}`
    : "This week";

  const nowMin = clock ? hhmmToMinutes(clock.now) : null;
  const hero = currentWeek?.hero ?? null;
  const todayDay = useMemo(
    () => currentWeek?.days.find((d) => d.isToday) ?? null,
    [currentWeek],
  );

  const laterToday = useMemo<InspectorLaterItem[]>(() => {
    if (!todayDay || nowMin === null || !currentWeek) return [];
    const seen = new Set<string>();
    const items: InspectorLaterItem[] = [];
    const startCursor = hero ? hero.endMin : nowMin;

    for (const b of todayDay.blocks) {
      if (b.kind === "done" || b.id === hero?.id) continue;
      if (b.endMin <= nowMin) continue;
      const key = `${b.kind}-${b.planId ?? ""}-${b.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ kind: "block", id: key, startMin: b.startMin, block: b });
    }

    const gaps = freeGaps(todayDay.blocks, startCursor, currentWeek.windowEnd);
    for (const g of gaps) {
      const nextBlock = todayDay.blocks.find((b) => b.startMin >= g.endMin);
      items.push({
        kind: "gap",
        id: `gap-${g.startMin}-${g.endMin}`,
        startMin: g.startMin,
        gap: g,
        nextIsClass: nextBlock?.kind === "class",
      });
    }

    items.sort((a, b) => a.startMin - b.startMin);
    return items.slice(0, 5);
  }, [todayDay, nowMin, currentWeek, hero]);

  const heroPlan = hero ? docs.find((p) => p.id === hero.planId) : undefined;
  const heroStep = heroPlan?.data.steps.find((s) => s.id === hero?.stepId);
  const heroDeliverable = heroPlan?.data.deliverables.find(
    (d) => d.id === heroStep?.deliverable_id,
  );
  const heroColor = hero?.courseColor ? getCourseColor(hero.courseColor) : null;
  const heroMeta = useMemo(() => {
    if (!heroPlan || !heroStep || !heroDeliverable) return null;
    const entry = progressByDeliverable(heroPlan.data.steps).get(
      heroDeliverable.id,
    );
    const pct =
      entry && entry.totalHours > 0
        ? Math.round((entry.doneHours / entry.totalHours) * 100)
        : 0;
    return {
      planId: heroPlan.id,
      deliverableId: heroDeliverable.id,
      deliverable: heroDeliverable.name,
      weight: heroDeliverable.weight_percent,
      percent: pct,
    };
  }, [heroPlan, heroStep, heroDeliverable]);

  const overload = useMemo(
    () =>
      scopedPlans.flatMap((p) =>
        overloadFromSteps(p.data.deliverables, p.data.steps).map((o) => {
          const del = p.data.deliverables.find((d) => d.id === o.deliverableId);
          return {
            ...o,
            planId: p.id,
            planTitle: p.title,
            dueDate: del?.due_date ?? null,
          };
        }),
      ),
    [scopedPlans],
  );

  const sheetPlan = sheetTarget
    ? docs.find((p) => p.id === sheetTarget.planId)
    : undefined;
  const sheetDeliverable: Deliverable | null =
    sheetPlan?.data.deliverables.find(
      (d) => d.id === sheetTarget?.deliverableId,
    ) ?? null;
  const sheetSteps = useMemo(
    () =>
      sheetPlan && sheetDeliverable
        ? sheetPlan.data.steps.filter(
            (s) => s.deliverable_id === sheetDeliverable.id,
          )
        : [],
    [sheetPlan, sheetDeliverable],
  );

  function startFocusFromWeek(block: TimelineBlock) {
    if (!block.planId) return;
    const state: FocusState = {
      planId: block.planId,
      stepId: block.stepId ?? "",
      sessionId: block.id,
      durationMin: Math.max(15, block.endMin - block.startMin),
      preset: defaultFocusPreset,
      startedAtMs: Date.now(),
      pausedAtMs: null,
      pausedTotalMs: 0,
    };
    saveFocusState(state);
    router.push("/");
  }

  const activePlanLabel =
    scopedPlans.length === 1 ? scopedPlans[0].title : "All active plans";

  const exportFirstPlanIcs = () => {
    const plan = scopedPlans[0] ?? docs[0];
    if (plan) {
      downloadPlanIcs(plan.data, plan.id, plan.title);
      toast.success("Calendar file (.ics) downloaded.");
    }
  };

  function stepWeek(delta: number) {
    setSlideDir(delta > 0 ? "next" : "prev");
    setWeekOffset((prev) => prev + delta);
    setThreeDayStart(null);
  }

  function jumpToToday() {
    // Stepping back to the current week reads as "backward" navigation.
    setSlideDir(weekOffset > 0 ? "prev" : null);
    setWeekOffset(0);
    setThreeDayStart(null);
  }

  // 2.4: the mobile 3-day slice slides with the same direction logic.
  function stepThreeDay(delta: number) {
    setSlideDir(delta > 0 ? "next" : "prev");
    setThreeDayStart((prev) => {
      const base =
        prev ?? Math.max(0, week?.days.findIndex((d) => d.isToday) ?? 0);
      return Math.min(4, Math.max(0, base + delta));
    });
  }

  const selectedMeta = useMemo<SelectedSessionMeta | null>(() => {
    if (!selectedItem) return null;
    const b = selectedItem.block;
    if (!b.planId) return null;
    const plan = docs.find((p) => p.id === b.planId);
    if (!plan) return null;
    const tag = planTags.find((t) => t.id === plan.id);
    const step = b.stepId
      ? plan.data.steps.find((s) => s.id === b.stepId)
      : undefined;
    const deliverable = step?.deliverable_id
      ? plan.data.deliverables.find((d) => d.id === step.deliverable_id)
      : undefined;
    return {
      planTitle: plan.title,
      courseLabel: tag?.label ?? planShortLabel(plan.title, plan.data),
      deliverableId: deliverable?.id ?? null,
      deliverableName: deliverable?.name ?? null,
      weightPercent: deliverable?.weight_percent ?? null,
      dueDate: deliverable?.due_date ?? null,
      stepEstHours: step?.est_hours ?? null,
      remainingBlocks: step ? step.sessions.filter((x) => !x.done).length : 0,
    };
  }, [selectedItem, docs, planTags]);

  const selectedBlockKey = selectedItem
    ? `${selectedItem.block.kind}-${selectedItem.block.planId ?? ""}-${selectedItem.block.id}-${selectedItem.date}`
    : null;

  // 2.2: course customization target for the enlarged modal — the owning
  // plan's color + short nickname, saved optimistically through the same
  // write path as tick/move.
  const courseCustomize = useMemo<
    import("./schedule-item-modal").CourseCustomize | null
  >(() => {
    if (!selectedItem?.block.planId) return null;
    const b = selectedItem.block;
    if (b.kind !== "session" && b.kind !== "hero" && b.kind !== "done") {
      return null;
    }
    const plan = docs.find((p) => p.id === b.planId);
    if (!plan) return null;
    return {
      color: colorMap.get(plan.id) ?? "indigo",
      shortLabel: plan.data.shortLabel ?? "",
      onSave: (patch: { color?: CourseColorKey; shortLabel?: string }) => {
        const before = plan.data;
        const next: PlanData = {
          ...before,
          color: patch.color ?? before.color,
          shortLabel:
            patch.shortLabel !== undefined
              ? patch.shortLabel.trim()
                ? patch.shortLabel.trim().slice(0, 16)
                : undefined
              : before.shortLabel,
        };
        void applyToPlan(plan.id, next, before, "Course updated.");
      },
    };
  }, [selectedItem, docs, colorMap, applyToPlan]);

  // Subject color customization for fixed classes tapped on the Week grid
  // (saved to every class with the same subject name in the timetable).
  const classCustomize = useMemo<
    import("./schedule-item-modal").ClassCustomize | null
  >(() => {
    if (!selectedItem || selectedItem.block.kind !== "class" || !tt) {
      return null;
    }
    const subjectName = selectedItem.block.title;
    const matched = tt.classes.find((c) => c.name === subjectName);
    if (!matched) return null;
    const explicit = tt.classes.find(
      (c) => c.name === subjectName && c.color !== undefined,
    )?.color;
    return {
      color: explicit,
      onSave: (color: CourseColorKey | null) => {
        const prevTt = tt;
        const nextTt: TimetableData = {
          ...tt,
          classes: tt.classes.map((c) => {
            if (c.name !== subjectName) return c;
            if (color === null) {
              return {
                id: c.id,
                day: c.day,
                start: c.start,
                end: c.end,
                name: c.name,
              };
            }
            return { ...c, color };
          }),
        };
        setTt(nextTt);
        setSelectedItem((cur) =>
          cur && cur.block.kind === "class" && cur.block.title === subjectName
            ? {
                ...cur,
                block: {
                  ...cur.block,
                  courseColor:
                    color ?? classColorKeyFor(subjectName, nextTt.classes),
                },
              }
            : cur,
        );
        saveTimetable(createClient(), nextTt)
          .then(() => toast.success("Subject color updated."))
          .catch(() => {
            setTt(prevTt);
            setNote("Could not save subject color. Check your connection.");
          });
      },
    };
  }, [selectedItem, tt]);

  // Days displayed on mobile (either all 7 or 3-day focus slice)
  const mobileDays: Array<{ day: WeekDay; originalIndex: number }> =
    useMemo(() => {
      if (!week) return [];
      const all = week.days.map((day, originalIndex) => ({
        day,
        originalIndex,
      }));
      if (mobileSpan === "week") return all;
      return all.slice(resolvedThreeDayStart, resolvedThreeDayStart + 3);
    }, [week, mobileSpan, resolvedThreeDayStart]);

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* Center column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top White Header Strip (R3 / F1 / T1 / D1) */}
        <header className="border-b border-line bg-surface">
          <div className="mx-auto w-full max-w-md px-4 pt-4 md:max-w-none md:px-6 md:py-4">
            <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                {/* Week title + < Today > week switcher */}
                <div className="flex items-center justify-between gap-2 md:justify-start">
                  <h1 className="truncate text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy md:text-[19px]">
                    {docs.length === 0 ? "This week" : weekTitle}
                  </h1>
                  <div
                    className="inline-flex items-center rounded-[8px] border border-line bg-background p-0.5"
                    role="group"
                    aria-label="Change week"
                  >
                    <button
                      type="button"
                      onClick={() => stepWeek(-1)}
                      aria-label="Previous week"
                      className="flex h-10 w-10 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface hover:text-deep-navy md:h-9 md:w-9"
                    >
                      <ChevronLeft size={15} strokeWidth={2.2} aria-hidden />
                    </button>
                    {weekOffset !== 0 ? (
                      <button
                        type="button"
                        onClick={jumpToToday}
                        className="h-8 rounded-[8px] px-2 font-mono text-[10.5px] font-semibold text-primary transition-colors hover:bg-surface"
                      >
                        Today
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => stepWeek(1)}
                      aria-label="Next week"
                      className="flex h-10 w-10 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface hover:text-deep-navy md:h-9 md:w-9"
                    >
                      <ChevronRight size={15} strokeWidth={2.2} aria-hidden />
                    </button>
                  </div>
                </div>

                <p className="mt-1 font-mono text-[11px] tabular text-muted">
                  {week ? (
                    <>
                      <span className="md:hidden">
                        {weekStats.doneSessions} of {weekStats.totalSessions}{" "}
                        done · {weekStats.remainingHours}h this week
                      </span>
                      <span className="hidden md:inline lg:hidden">
                        {scopedPlans.length === 1
                          ? `${scopedPlans[0].title} · `
                          : ""}
                        {weekStats.nearestDue
                          ? `Due ${formatYMD(weekStats.nearestDue)} · `
                          : ""}
                        {weekStats.doneSessions} of {weekStats.totalSessions}{" "}
                        done · {weekStats.remainingHours}h this week
                      </span>
                      <span className="hidden lg:inline">
                        {weekStats.doneSessions} of {weekStats.totalSessions}{" "}
                        sessions done · {weekStats.remainingHours}h remaining{" "}
                        {week.isCurrentWeek ? "this week" : "in this week"}
                      </span>
                    </>
                  ) : clock ? (
                    formatYMD(clock.today)
                  ) : (
                    ""
                  )}
                </p>
              </div>

              {docs.length > 0 ? (
                <div className="flex shrink-0 flex-row flex-wrap items-center justify-start gap-1.5 md:justify-end md:gap-2">
                  {/* 1.4: phone users reach plan management (rubrics,
                      WhatsApp summary) without returning to Now. Mobile
                      header stays at most 2 clean rows: Plans + Timetable
                      side-by-side, Re-plan wrapping below when needed. */}
                  <Link
                    href="/plan"
                    className="inline-flex h-9 items-center rounded-[8px] border border-line bg-background px-2.5 text-[11.5px] font-semibold text-primary transition-colors hover:bg-primary-surface md:hidden"
                  >
                    Plans ›
                  </Link>
                  <Link
                    href="/timetable"
                    className="inline-flex h-9 items-center rounded-[8px] border border-line bg-background px-2.5 text-[11.5px] font-semibold text-primary transition-colors hover:bg-primary-surface md:h-9 md:px-3.5 md:text-[12.5px]"
                  >
                    <span className="md:hidden">Timetable ›</span>
                    <span className="hidden md:inline lg:hidden">
                      Edit timetable
                    </span>
                    <span className="hidden lg:inline">Timetable</span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleReplanAll}
                    disabled={busy}
                    className="inline-flex h-9 items-center btn-pandan px-3 text-[11.5px] disabled:opacity-50 md:px-4 md:text-[12.5px]"
                  >
                    <span className="md:hidden">
                      {docs.length > 1 ? "Re-plan all" : "Re-plan"}
                    </span>
                    <span className="hidden md:inline lg:hidden">
                      {docs.length > 1 ? "Re-plan all" : "Re-plan"}
                    </span>
                    <span className="hidden lg:inline">
                      {docs.length > 1 ? "Re-plan all" : "Re-plan from now"}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>

            {/* Mobile toolbar: color-coded filter pills + Dim classes + 3-Day/Week toggle */}
            <div className="mt-3 flex items-center justify-between gap-2 md:hidden">
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
                {docs.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setFilter("all")}
                      aria-pressed={filter === "all"}
                      className={cn(
                        "h-7 shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition-colors",
                        filter === "all"
                          ? "bg-primary text-white"
                          : "border border-line bg-background text-muted",
                      )}
                    >
                      All ({docs.length})
                    </button>
                    {planTags.map((t) => {
                      const active = filter === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setFilter(active ? "all" : t.id)}
                          aria-pressed={active}
                          className={cn(
                            "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-colors",
                            active
                              ? "text-white"
                              : "border border-line bg-background text-deep-navy",
                          )}
                          style={
                            active
                              ? { backgroundColor: t.token.bar }
                              : undefined
                          }
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{
                              backgroundColor: active ? "#FFFFFF" : t.token.bar,
                            }}
                            aria-hidden="true"
                          />
                          {t.label}
                        </button>
                      );
                    })}
                  </>
                ) : null}

                <button
                  type="button"
                  onClick={() => setDimClasses((v) => !v)}
                  aria-pressed={dimClasses}
                  className={cn(
                    "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors",
                    dimClasses
                      ? "border-secondary bg-primary-surface text-primary-ink"
                      : "border-line bg-background text-muted",
                  )}
                >
                  {dimClasses ? (
                    <EyeOff size={11} aria-hidden />
                  ) : (
                    <Eye size={11} aria-hidden />
                  )}
                  Classes
                </button>

                {/* 1.5: quick one-off busy block (drawer: date/time/label). */}
                <button
                  type="button"
                  onClick={() => setBusySheetOpen(true)}
                  aria-label="Add a busy block"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line bg-background px-2.5 text-[11px] font-semibold text-muted transition-colors hover:text-deep-navy"
                >
                  <Plus size={11} strokeWidth={2.4} aria-hidden />
                  Busy
                </button>
              </div>

              {/* Mobile Week | 3-Day density switch (2.3 sliding segmented) */}
              <SegmentedControl
                size="sm"
                ariaLabel="Mobile view density"
                options={[
                  { value: "week", label: "7d" },
                  { value: "3day", label: "3d" },
                ]}
                value={mobileSpan}
                onChange={setMobileSpan}
                className="shrink-0"
              />
            </div>

            {/* Mobile integrated day header row (7-day OR 3-day slice with slide arrows) */}
            {week ? (
              <div className="mt-2.5 pb-2.5 md:hidden">
                {mobileSpan === "3day" ? (
                  <div className="grid grid-cols-[34px_repeat(3,minmax(0,1fr))] items-center">
                    <div className="flex items-center justify-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => stepThreeDay(-1)}
                        disabled={resolvedThreeDayStart <= 0}
                        aria-label="Earlier days"
                        className="flex h-6 w-4 items-center justify-center text-muted disabled:opacity-30"
                      >
                        <ChevronLeft size={13} aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepThreeDay(1)}
                        disabled={resolvedThreeDayStart >= 4}
                        aria-label="Later days"
                        className="flex h-6 w-4 items-center justify-center text-muted disabled:opacity-30"
                      >
                        <ChevronRight size={13} aria-hidden />
                      </button>
                    </div>
                    {mobileDays.map(({ day, originalIndex }) => (
                      <DayHeaderCell
                        key={`m3-head-${day.date}`}
                        day={day}
                        label={`${DAY_NAMES[originalIndex]} ${Number(day.date.slice(8))}`}
                        focusedPlanId={focusedPlanId}
                        onClickDeadline={(dl) =>
                          setSheetTarget({
                            planId: dl.planId,
                            deliverableId: dl.deliverableId,
                          })
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-[34px_repeat(7,minmax(0,1fr))] items-center">
                    <div aria-hidden="true" />
                    {mobileDays.map(({ day, originalIndex }) => (
                      <DayHeaderCell
                        key={`m7-head-${day.date}`}
                        day={day}
                        label={`${DAY_NAMES[originalIndex][0]} ${Number(day.date.slice(8))}`}
                        focusedPlanId={focusedPlanId}
                        compact
                        onClickDeadline={(dl) =>
                          setSheetTarget({
                            planId: dl.planId,
                            deliverableId: dl.deliverableId,
                          })
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="h-3 md:hidden" />
            )}
          </div>
        </header>

        {/* Main Canvas Area */}
        <div className="mx-auto w-full max-w-md flex-1 md:max-w-none md:px-5 md:pb-6 md:pt-4">
          {/* 3.2: dismissible 3-step Getting-Started checklist. */}
          <GettingStartedCard
            timetable={tt}
            planCount={docs.length}
            hasDoneSession={weekStats.doneSessions > 0}
          />

          {docs.length === 0 ? (
            <div className="relative mx-4 mt-4 rounded-[16px] border-2 border-line bg-surface p-4 md:mx-0 md:mb-4 md:mt-0">
              {/* 3.3: on-demand Quick Guide from the empty state. */}
              <QuickGuideTrigger className="absolute right-3 top-3" />
              <h2 className="text-[15px] font-semibold text-deep-navy">
                No plans yet
              </h2>
              <p className="mt-1 text-[13px] text-muted">
                Your classes are below. Paste a brief and PlanDulu will fit the
                work into the gaps.
              </p>
              <Link
                href="/start"
                className="mt-3 flex h-11 items-center justify-center btn-pandan text-[13px] leading-5"
              >
                Make my plan
              </Link>
            </div>
          ) : null}

          {/* Tablet/Desktop filter bar: color-coded course focus pills + Dim classes */}
          <div className="mb-3 hidden flex-wrap items-center justify-between gap-2 md:flex">
            <div className="flex flex-wrap items-center gap-2">
              {docs.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    aria-pressed={filter === "all"}
                    className={cn(
                      "h-8 shrink-0 rounded-full px-3.5 text-[12px] font-semibold transition-colors",
                      filter === "all"
                        ? "bg-primary text-white"
                        : "border border-line bg-surface text-muted hover:text-deep-navy",
                    )}
                  >
                    All plans ({docs.length})
                  </button>
                  {planTags.map((t) => {
                    const active = filter === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFilter(active ? "all" : t.id)}
                        aria-pressed={active}
                        className={cn(
                          "inline-flex h-8 shrink-0 items-center gap-2 rounded-full px-3.5 text-[12px] font-semibold transition-colors",
                          active
                            ? "text-white"
                            : "border border-line bg-surface text-deep-navy hover:bg-background",
                        )}
                        style={
                          active ? { backgroundColor: t.token.bar } : undefined
                        }
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: active ? "#FFFFFF" : t.token.bar,
                          }}
                          aria-hidden="true"
                        />
                        {t.label}
                      </button>
                    );
                  })}
                  {focusedPlanId ? (
                    <span className="text-[11px] text-muted">
                      Other plans dimmed
                    </span>
                  ) : null}
                </>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {/* 1.5: quick one-off busy block (drawer: date/time/label). */}
              <button
                type="button"
                onClick={() => setBusySheetOpen(true)}
                aria-label="Add a busy block"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 text-[12px] font-semibold text-muted transition-colors hover:text-deep-navy"
              >
                <Plus size={13} strokeWidth={2.4} aria-hidden />
                Busy
              </button>

              <button
                type="button"
                onClick={() => setDimClasses((v) => !v)}
                aria-pressed={dimClasses}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors",
                  dimClasses
                    ? "border-secondary bg-primary-surface text-primary-ink"
                    : "border-line bg-surface text-muted hover:text-deep-navy",
                )}
              >
                {dimClasses ? (
                  <EyeOff size={13} aria-hidden />
                ) : (
                  <Eye size={13} aria-hidden />
                )}
                {dimClasses ? "Classes dimmed" : "Dim classes"}
              </button>
            </div>
          </div>

          {/* Deadlines in this visible week strip (clickable -> opens R9 Step Sheet) */}
          {weekDeadlines.length > 0 ? (
            <div className="mx-3 mb-2.5 mt-2.5 flex flex-wrap items-center gap-1.5 md:mx-0 md:mb-3 md:mt-0">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Flag size={11} className="text-urgent" aria-hidden />
                Due this week:
              </span>
              {weekDeadlines.map((dl) => {
                const token = getCourseColor(dl.courseColor);
                return (
                  <button
                    key={`${dl.planId}-${dl.deliverableId}`}
                    type="button"
                    onClick={() =>
                      setSheetTarget({
                        planId: dl.planId,
                        deliverableId: dl.deliverableId,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-deep-navy transition-colors hover:border-secondary hover:bg-primary-surface/50"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: token.bar }}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[10px] tabular text-muted">
                      {formatYMD(dl.date).replace(/^[A-Za-z]+ /, "")}
                    </span>
                    <span className="max-w-[140px] truncate">
                      {dl.deliverableName}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* 1.4: compact amber overload banner above the MOBILE grid
              (matching PlanHealthCard's earned-amber style). */}
          {overload.length > 0 ? (
            <Link
              href={`/plan?id=${overload[0].planId}`}
              className="mx-3 mb-2.5 mt-1 flex items-center gap-2 rounded-[8px] border border-[var(--urgent-border)] bg-[var(--urgent-bg)] px-3 py-2 text-[11.5px] font-medium text-[var(--urgent-text)] transition-colors hover:border-[var(--urgent-border)] md:hidden"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-urgent"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                {Math.round(
                  overload.reduce((s, o) => s + o.hoursShort, 0) * 10,
                ) / 10}
                h didn&apos;t fit
                {overload[0].dueDate
                  ? ` before ${formatYMD(overload[0].dueDate)}`
                  : ""}{" "}
                — check Plan details ›
              </span>
            </Link>
          ) : null}

          {!clock ? (
            <div
              className="px-4 pt-4 md:px-0 md:pt-0"
              aria-busy="true"
              aria-label="Loading week grid"
            >
              <div className="h-[520px] animate-pulse rounded-[16px] border-2 border-line bg-track" />
            </div>
          ) : null}

          {/* Week Grid: mobile renders 7d or 3d; md+ always renders full 7d card */}
          {week ? (
            <div className="md:overflow-hidden md:rounded-[12px] md:border md:border-line md:bg-surface">
              {/* Mobile grid (respects 7d vs 3d toggle) */}
              <div className="md:hidden">
                <WeekGrid
                  week={week}
                  visibleDays={mobileDays}
                  multiPlan={docs.length > 1}
                  focusedPlanId={focusedPlanId}
                  dimClasses={dimClasses}
                  nowMin={nowMin ?? week.windowStart}
                  busy={busy}
                  isThreeDay={mobileSpan === "3day"}
                  showDesktopHeader={false}
                  selectedBlockKey={selectedBlockKey}
                  pxPerHour={density === "spacious" ? 54 : 40}
                  slideDir={slideDir}
                  onSelect={selectItem}
                  onMove={moveBlock}
                  onClickDeadline={(dl) =>
                    setSheetTarget({
                      planId: dl.planId,
                      deliverableId: dl.deliverableId,
                    })
                  }
                />
              </div>

              {/* Tablet / Desktop grid (always 7 columns with full headers) */}
              <div className="hidden md:block">
                <WeekGrid
                  week={week}
                  visibleDays={week.days.map((day, originalIndex) => ({
                    day,
                    originalIndex,
                  }))}
                  multiPlan={docs.length > 1}
                  focusedPlanId={focusedPlanId}
                  dimClasses={dimClasses}
                  nowMin={nowMin ?? week.windowStart}
                  busy={busy}
                  isThreeDay={false}
                  showDesktopHeader
                  selectedBlockKey={selectedBlockKey}
                  pxPerHour={density === "spacious" ? 54 : 40}
                  slideDir={slideDir}
                  onSelect={selectItem}
                  onMove={moveBlock}
                  onClickDeadline={(dl) =>
                    setSheetTarget({
                      planId: dl.planId,
                      deliverableId: dl.deliverableId,
                    })
                  }
                />
              </div>

              {/* Footer Legend: dynamic course color dots + 0 overlaps */}
              <div className="border-t border-line bg-surface px-4 py-3 md:flex md:items-center md:justify-between md:px-4 md:py-2.5">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-0.5" aria-hidden>
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: COURSE_COLORS.indigo.bar }}
                      />
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: COURSE_COLORS.teal.bar }}
                      />
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: COURSE_COLORS.plum.bar }}
                      />
                    </span>
                    <span className="text-[11px] font-medium text-muted">
                      Classes
                    </span>
                  </span>
                  {docs.length > 1 ? (
                    planTags.map((t) => (
                      <span key={t.id} className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: t.token.bar }}
                        />
                        <span className="font-mono text-[10.5px] font-semibold text-deep-navy">
                          {t.label}
                        </span>
                      </span>
                    ))
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-[3px] border"
                        style={{
                          backgroundColor:
                            planTags[0]?.token.surface ?? "#EDF6FF",
                          borderColor: planTags[0]?.token.bar ?? "#0E6B53",
                        }}
                      />
                      <span className="text-[11px] font-medium text-muted">
                        Planned
                      </span>
                    </span>
                  )}
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-primary" />
                    <span className="text-[11px] font-medium text-muted">
                      Next up
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] border border-line bg-track" />
                    <span className="text-[11px] font-medium text-muted">
                      Done
                    </span>
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] text-muted md:mt-0">
                  Tap any block to expand · Hold to move
                  {week.laterCount > 0 ? (
                    <>
                      {" "}
                      ·{" "}
                      <button
                        type="button"
                        onClick={() => stepWeek(1)}
                        className="font-semibold text-primary hover:text-deep-navy"
                      >
                        +{week.laterCount} next week ›
                      </button>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
          ) : null}

          {note ? (
            <p
              role="status"
              className="mx-4 mt-3 rounded-[12px] border border-[var(--urgent-border)] bg-[var(--urgent-bg)] px-3.5 py-2.5 text-[13px] text-[var(--urgent-text)] md:mx-0"
            >
              {note}
            </p>
          ) : null}

          {/* T1: 2-column bottom deck (tablet only, md to <lg) */}
          <div className="mt-4 hidden grid-cols-2 gap-4 md:grid lg:hidden">
            <HeroInspectorCard
              hero={hero}
              heroMeta={heroMeta}
              heroColor={heroColor}
              totalSessions={weekStats.totalSessions}
              busy={busy}
              onTick={toggleBlock}
              onMove={moveBlock}
              onStartFocus={startFocusFromWeek}
              onOpenDeliverable={
                heroMeta
                  ? () =>
                      setSheetTarget({
                        planId: heroMeta.planId,
                        deliverableId: heroMeta.deliverableId,
                      })
                  : undefined
              }
            />
            <PlanHealthCard
              title="Plan health"
              rightStat={
                weekStats.totalHours > 0
                  ? `${weekStats.doneHours}h / ${weekStats.totalHours}h · ${Math.round(
                      (weekStats.doneHours / weekStats.totalHours) * 100,
                    )}%`
                  : `${weekStats.doneSessions}/${weekStats.totalSessions}`
              }
              percent={
                weekStats.totalHours > 0
                  ? Math.round(
                      (weekStats.doneHours / weekStats.totalHours) * 100,
                    )
                  : weekStats.totalSessions > 0
                    ? Math.round(
                        (weekStats.doneSessions / weekStats.totalSessions) *
                          100,
                      )
                    : 0
              }
              overload={overload}
              hasPlan={docs.length > 0}
              onExportIcs={exportFirstPlanIcs}
            />
          </div>
        </div>
      </div>

      {/* D1: full-height persistent white right inspector pane (desktop lg+) */}
      <aside
        aria-label="Today inspector"
        className="hidden w-[348px] shrink-0 flex-col gap-4 border-l border-line bg-surface p-5 xl:w-[360px] lg:flex"
      >
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider tabular text-muted">
            {clock ? `Today · ${formatYMD(clock.today)}` : "Today"}
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-primary hover:text-deep-navy"
          >
            Now
            <ChevronRight size={13} strokeWidth={2.2} aria-hidden />
          </Link>
        </div>

        <HeroInspectorCard
          hero={hero}
          heroMeta={heroMeta}
          heroColor={heroColor}
          totalSessions={weekStats.totalSessions}
          busy={busy}
          onTick={toggleBlock}
          onMove={moveBlock}
          onStartFocus={startFocusFromWeek}
          onOpenDeliverable={
            heroMeta
              ? () =>
                  setSheetTarget({
                    planId: heroMeta.planId,
                    deliverableId: heroMeta.deliverableId,
                  })
              : undefined
          }
        />

        {/* D1: Later today list */}
        <div>
          <p className="mb-2.5 text-[12.5px] font-bold text-deep-navy">
            Later today
          </p>
          {laterToday.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-line bg-background px-3.5 py-3 text-[12px] text-muted">
              Nothing else scheduled today.
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {laterToday.map((item) => {
                if (item.kind === "gap") {
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-0.5 rounded-[8px] border border-dashed border-line bg-surface px-3.5 py-2.5"
                    >
                      <span className="text-[12.5px] font-medium text-muted">
                        {item.nextIsClass ? "Free until class" : "Free time"}
                      </span>
                      <span className="font-mono text-[10.5px] tabular text-muted">
                        {formatHhmm(minuteToHhmm(item.gap.startMin))} –{" "}
                        {formatHhmm(minuteToHhmm(item.gap.endMin))}
                      </span>
                    </li>
                  );
                }
                const b = item.block;
                const token =
                  b.kind !== "class" ? getCourseColor(b.courseColor) : null;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "flex flex-col gap-0.5 rounded-[8px] px-3.5 py-2.5",
                      b.kind === "class"
                        ? "bg-class text-deep-navy"
                        : "border text-deep-navy",
                    )}
                    style={
                      token
                        ? {
                            backgroundColor: token.surface,
                            borderColor: token.border,
                            borderLeftWidth: 3,
                            borderLeftColor: token.bar,
                          }
                        : undefined
                    }
                  >
                    <span className="truncate text-[13px] font-semibold">
                      {b.kind === "class" ? `${b.title} (Class)` : b.title}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-[10.5px] tabular",
                        b.kind === "class" ? "text-deep-navy/75" : "text-muted",
                      )}
                    >
                      {formatHhmm(b.start)} – {formatHhmm(b.end)}
                      {b.kind !== "class"
                        ? ` · ${formatGapMinutes(b.endMin - b.startMin)}`
                        : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-auto flex flex-col gap-3 pt-2">
          <PlanHealthCard
            title={activePlanLabel}
            rightStat={`${
              weekStats.totalHours > 0
                ? Math.round((weekStats.doneHours / weekStats.totalHours) * 100)
                : weekStats.totalSessions > 0
                  ? Math.round(
                      (weekStats.doneSessions / weekStats.totalSessions) * 100,
                    )
                  : 0
            }%`}
            percent={
              weekStats.totalHours > 0
                ? Math.round((weekStats.doneHours / weekStats.totalHours) * 100)
                : weekStats.totalSessions > 0
                  ? Math.round(
                      (weekStats.doneSessions / weekStats.totalSessions) * 100,
                    )
                  : 0
            }
            overload={overload}
            hasPlan={false}
            onExportIcs={exportFirstPlanIcs}
            compact
          />

          {docs.length > 0 ? (
            <button
              type="button"
              onClick={exportFirstPlanIcs}
              className="flex h-11 w-full items-center justify-center gap-1.5 btn-outline bg-surface px-3 text-[13px] text-deep-navy"
            >
              <CalendarPlus size={14} strokeWidth={2} aria-hidden />
              Add to calendar (.ics)
            </button>
          ) : null}
        </div>
      </aside>

      {/* 1.5: quick one-off busy block drawer (saves + re-plans in one step) */}
      <BusyBlockSheet
        open={busySheetOpen}
        onOpenChange={setBusySheetOpen}
        today={clock?.today ?? todayInMalaysia()}
        busy={busy}
        onSubmit={(block) => void addBusyBlock(block)}
      />

      {/* Smooth-enlarge Schedule Item Modal (FLIP from clicked tile) */}
      <ScheduleItemModal
        item={selectedItem}
        meta={selectedMeta}
        busy={busy}
        onClose={() => setSelectedItem(null)}
        onToggleDone={toggleBlock}
        onMove={moveBlock}
        onStartFocus={startFocusFromWeek}
        courseCustomize={courseCustomize}
        classCustomize={classCustomize}
        onOpenSteps={
          selectedItem?.block.planId && selectedMeta?.deliverableId
            ? () =>
                setSheetTarget({
                  planId: selectedItem.block.planId!,
                  deliverableId: selectedMeta.deliverableId!,
                })
            : undefined
        }
      />

      {/* R9: Deliverable Step Sheet */}
      <StepSheet
        open={sheetTarget !== null && sheetDeliverable !== null}
        onOpenChange={(open) => {
          if (!open) setSheetTarget(null);
        }}
        deliverable={sheetDeliverable}
        steps={sheetSteps}
        onToggleStep={toggleSheetStep}
        busy={busy}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Day Header Cell (with Today pill + subtle Due marker dot/badge)
// ---------------------------------------------------------------------------

function DayHeaderCell(props: {
  day: WeekDay;
  label: string;
  focusedPlanId: string | null;
  compact?: boolean;
  onClickDeadline: (dl: DayDeadline) => void;
}) {
  const { day, label, focusedPlanId, compact = false, onClickDeadline } = props;
  const visibleDeadlines = focusedPlanId
    ? day.deadlines.filter((dl) => dl.planId === focusedPlanId)
    : day.deadlines;

  return (
    <div className="flex flex-col items-center gap-1 px-0.5">
      {day.isToday ? (
        <span className="inline-flex h-[26px] items-center justify-center rounded-[8px] bg-primary px-2 font-mono text-[10.5px] font-semibold leading-none tabular text-white md:px-2.5">
          {label}
        </span>
      ) : (
        <span className="flex h-[26px] items-center font-mono text-[10.5px] font-medium leading-none tabular text-muted">
          {label}
        </span>
      )}

      {visibleDeadlines.length > 0 ? (
        <button
          type="button"
          onClick={() => onClickDeadline(visibleDeadlines[0])}
          title={visibleDeadlines
            .map((dl) => `Due: ${dl.deliverableName} (${dl.courseTag})`)
            .join(" · ")}
          className="inline-flex min-h-[24px] items-center gap-1 rounded-full bg-[var(--urgent-bg)] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-urgent ring-1 ring-inset ring-[var(--urgent-border)]"
        >
          {visibleDeadlines.slice(0, 2).map((dl) => (
            <span
              key={dl.deliverableId}
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: getCourseColor(dl.courseColor).bar,
              }}
            />
          ))}
          {!compact ? <span>Due</span> : null}
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared T1 + D1 Inspector Cards
// ---------------------------------------------------------------------------

function HeroInspectorCard(props: {
  hero: TimelineBlock | null;
  heroMeta: {
    deliverable: string;
    weight: number | null;
    percent: number;
  } | null;
  heroColor: CourseColorToken | null;
  totalSessions: number;
  busy: boolean;
  onTick: (block: TimelineBlock) => void;
  onMove: (block: TimelineBlock) => void;
  onStartFocus: (block: TimelineBlock) => void;
  onOpenDeliverable?: () => void;
}) {
  const {
    hero,
    heroMeta,
    heroColor,
    totalSessions,
    busy,
    onTick,
    onMove,
    onStartFocus,
    onOpenDeliverable,
  } = props;

  if (!hero) {
    return (
      <div className="flex flex-col justify-center rounded-[16px] border-2 border-line bg-background p-4">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-faint">
          Next up · today
        </p>
        <p className="mt-1.5 text-[13px] text-muted">
          {totalSessions > 0
            ? "All done for today — remaining sessions are on upcoming days."
            : "No study sessions scheduled yet."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col rounded-[16px] border-2 border-primary-lip border-b-4 bg-primary p-4 text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--label-on-primary)]">
          {heroColor ? (
            <span
              className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/40"
              style={{ backgroundColor: heroColor.surface }}
              aria-hidden="true"
            />
          ) : null}
          <span className="truncate">
            Next up ·{" "}
            {heroMeta
              ? `${heroMeta.deliverable}${
                  heroMeta.weight !== null
                    ? ` (${Math.round(heroMeta.weight)}%)`
                    : ""
                }`
              : "Today"}
          </span>
        </span>
        {heroMeta && onOpenDeliverable ? (
          <button
            type="button"
            onClick={onOpenDeliverable}
            className="shrink-0 rounded-md bg-white/15 px-2 py-0.5 font-mono text-[10px] font-medium tabular text-[var(--label-on-primary)] transition-colors hover:bg-white/25"
          >
            Steps ›
          </button>
        ) : null}
      </div>

      <h2 className="mt-2 truncate text-[16px] font-semibold text-white">
        {hero.title}
      </h2>
      <p className="mt-1 font-mono text-[11px] tabular text-[var(--label-on-primary)]">
        {formatHhmm(hero.start)} – {formatHhmm(hero.end)} ·{" "}
        {formatGapMinutes(hero.endMin - hero.startMin)}
      </p>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onTick(hero)}
          disabled={busy}
          className="flex h-10 flex-1 items-center justify-center gap-1.5 btn-hero px-3 text-[13px] disabled:opacity-60"
        >
          <Check size={14} strokeWidth={2.5} aria-hidden />
          Mark done
        </button>
        <button
          type="button"
          onClick={() => onMove(hero)}
          disabled={busy}
          className="h-10 rounded-[8px] border border-white/20 bg-white/10 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/20 active:scale-[0.98] disabled:opacity-60"
        >
          Move
        </button>
        <button
          type="button"
          onClick={() => onStartFocus(hero)}
          disabled={busy}
          aria-label="Start focus session"
          title="Start focus session"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20 active:scale-[0.98] disabled:opacity-60"
        >
          <Play size={14} fill="currentColor" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function PlanHealthCard(props: {
  title: string;
  rightStat: string;
  percent: number;
  overload: Array<{
    deliverableId: string;
    hoursShort: number;
    planTitle: string;
    dueDate: string | null;
  }>;
  hasPlan: boolean;
  onExportIcs: () => void;
  compact?: boolean;
}) {
  const {
    title,
    rightStat,
    percent,
    overload,
    hasPlan,
    onExportIcs,
    compact = false,
  } = props;

  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-[16px] border-2 border-line p-4",
        compact ? "bg-background" : "bg-surface",
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[13.5px] font-bold text-deep-navy">
            {title}
          </p>
          <span className="shrink-0 font-mono text-[11px] font-semibold tabular text-primary">
            {rightStat}
          </span>
        </div>
        <div className="mt-2.5">
          <ProgressBar value={percent} />
        </div>

        {overload.length > 0 ? (
          <div className="mt-3 flex flex-col gap-1.5">
            {overload.map((o) => (
              <p
                key={`${o.planTitle}-${o.deliverableId}`}
                className="flex items-center gap-2 rounded-[8px] border border-[var(--urgent-border)] bg-[var(--urgent-bg)] px-3 py-2 text-[11.5px] font-medium text-[var(--urgent-text)]"
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-urgent"
                  aria-hidden="true"
                />
                <span>
                  {Math.round(o.hoursShort * 10) / 10}h didn&apos;t fit
                  {o.dueDate ? ` before ${formatYMD(o.dueDate)}` : ""}
                </span>
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {hasPlan ? (
        <button
          type="button"
          onClick={onExportIcs}
          className="mt-3.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-[8px] border border-line bg-background px-3 text-[12.5px] font-semibold text-deep-navy transition-colors hover:bg-primary-surface/50 active:scale-[0.98]"
        >
          Add to calendar (.ics)
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Figma + ProReg Calendar Grid (supports 7-day AND mobile 3-day focus view)
// ---------------------------------------------------------------------------

function WeekGrid(props: {
  week: WeekViewData;
  visibleDays: Array<{ day: WeekDay; originalIndex: number }>;
  multiPlan: boolean;
  focusedPlanId: string | null;
  dimClasses: boolean;
  nowMin: number;
  busy: boolean;
  isThreeDay: boolean;
  showDesktopHeader: boolean;
  selectedBlockKey: string | null;
  /** 2.3: vertical density — compact 40px/hour, spacious 54px/hour. */
  pxPerHour: number;
  /** 2.4: last navigation direction (drives the columns slide). */
  slideDir: "next" | "prev" | null;
  onSelect: (item: SelectedGridItem) => void;
  onMove: (block: TimelineBlock) => void;
  onClickDeadline: (dl: DayDeadline) => void;
}) {
  const {
    week,
    visibleDays,
    multiPlan,
    focusedPlanId,
    dimClasses,
    nowMin,
    busy,
    isThreeDay,
    showDesktopHeader,
    selectedBlockKey,
    pxPerHour,
    slideDir,
    onSelect,
    onMove,
    onClickDeadline,
  } = props;
  const padTopMin = 30;
  const padBottomMin = 45;
  const rangeStart = week.windowStart - padTopMin;
  const rangeEnd = week.windowEnd + padBottomMin;
  const totalMin = Math.max(60, rangeEnd - rangeStart);
  const totalHours = totalMin / 60;

  const pctY = (min: number) => `${((min - rangeStart) / totalMin) * 100}%`;
  const pctH = (startMin: number, endMin: number) =>
    `${((endMin - startMin) / totalMin) * 100}%`;

  const majorHours: number[] = [];
  const firstEvenHour =
    week.windowStart % 120 === 0
      ? week.windowStart
      : week.windowStart + (120 - (week.windowStart % 120));
  for (let m = firstEvenHour; m <= week.windowEnd; m += 120) {
    majorHours.push(m);
  }

  const nowVisible = nowMin >= week.windowStart && nowMin <= week.windowEnd;
  const gridHeightPx = Math.round(totalHours * pxPerHour);

  return (
    <div>
      {showDesktopHeader ? (
        <div className="grid grid-cols-[50px_repeat(7,minmax(0,1fr))] items-start border-b border-line bg-surface py-2.5">
          <div aria-hidden="true" />
          {visibleDays.map(({ day, originalIndex }) => (
            <DayHeaderCell
              key={`head-${day.date}`}
              day={day}
              label={`${DAY_NAMES[originalIndex]} ${Number(day.date.slice(8))}`}
              focusedPlanId={focusedPlanId}
              onClickDeadline={onClickDeadline}
            />
          ))}
        </div>
      ) : null}

      <div
        className="grid grid-cols-[34px_1fr] bg-background md:grid-cols-[50px_1fr] md:bg-surface"
        role="region"
        aria-label="This week's schedule grid"
      >
        {/* Left mono time gutter */}
        <div
          className="relative border-r border-grid"
          style={{ height: `${gridHeightPx}px` }}
          aria-hidden="true"
        >
          {majorHours.map((m) => (
            <span
              key={`g-${m}`}
              className="absolute right-1.5 -translate-y-1/2 font-mono text-[9.5px] tabular text-faint whitespace-nowrap md:right-2.5"
              style={{ top: pctY(m) }}
            >
              <span className="md:hidden">{compactHour(m, false)}</span>
              <span className="hidden md:inline">{compactHour(m, true)}</span>
            </span>
          ))}
        </div>

        {/* Equal-width day columns (3 or 7) — keyed by the visible window
            so week steps and 3-day slides re-mount with a directional
            entrance (2.4). */}
        <div
          key={`${week.weekStart}-${visibleDays[0]?.day.date ?? ""}`}
          className={cn(
            "relative grid",
            slideDir === "next" && "pd-slide-next",
            slideDir === "prev" && "pd-slide-prev",
            isThreeDay ? "grid-cols-3" : "grid-cols-7",
          )}
          style={{ height: `${gridHeightPx}px` }}
        >
          {/* Clean 2-hour horizontal hairlines */}
          {majorHours.map((m) => (
            <div
              key={`h-${m}`}
              className="pointer-events-none absolute inset-x-0 h-px bg-grid"
              style={{ top: pctY(m) }}
            />
          ))}

          {visibleDays.map(({ day, originalIndex }) => (
            <div
              key={`col-${day.date}`}
              className={cn(
                "relative border-r border-grid last:border-r-0",
                day.isToday && "bg-primary-surface/40",
              )}
            >
              {day.blocks.map((b) => {
                const isSessionLike =
                  b.kind === "session" ||
                  b.kind === "hero" ||
                  b.kind === "done";
                const dimmedByPlan =
                  focusedPlanId !== null &&
                  isSessionLike &&
                  b.planId !== focusedPlanId;
                const blockKey = `${b.kind}-${b.planId ?? ""}-${b.id}-${day.date}`;
                return (
                  <GridBlock
                    key={`${b.kind}-${b.planId ?? ""}-${b.id}`}
                    block={b}
                    date={day.date}
                    top={pctY(b.startMin)}
                    height={pctH(b.startMin, b.endMin)}
                    durationMin={b.endMin - b.startMin}
                    dayName={DAY_NAMES[originalIndex]}
                    multiPlan={multiPlan}
                    dimmed={dimmedByPlan}
                    dimClass={dimClasses && b.kind === "class"}
                    isSelected={selectedBlockKey === blockKey}
                    wideCard={isThreeDay}
                    busy={busy}
                    onSelect={onSelect}
                    onMove={onMove}
                  />
                );
              })}

              {nowVisible && day.isToday ? (
                <div
                  className="pointer-events-none absolute inset-x-0.5 z-20 flex items-center"
                  style={{ top: pctY(nowMin) }}
                  aria-hidden="true"
                >
                  <span className="-ml-[5px] h-2.5 w-2.5 shrink-0 rounded-full bg-primary md:hidden" />
                  <span className="h-[2px] flex-1 rounded-full bg-primary" />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GridBlock(props: {
  block: TimelineBlock;
  date: string;
  top: string;
  height: string;
  durationMin: number;
  dayName: string;
  multiPlan: boolean;
  dimmed: boolean;
  dimClass: boolean;
  isSelected: boolean;
  wideCard: boolean;
  busy: boolean;
  onSelect: (item: SelectedGridItem) => void;
  onMove: (block: TimelineBlock) => void;
}) {
  const {
    block: b,
    date,
    top,
    height,
    durationMin,
    dayName,
    multiPlan,
    dimmed,
    dimClass,
    isSelected,
    wideCard,
    busy,
    onSelect,
    onMove,
  } = props;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const clear = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  useEffect(() => clear, [clear]);

  const canHoldMove =
    b.kind === "session" || b.kind === "hero" || b.kind === "done";

  const handleDown = (e: React.PointerEvent) => {
    if (busy || !canHoldMove) return;
    fired.current = false;
    start.current = { x: e.clientX, y: e.clientY };
    clear();
    timer.current = setTimeout(() => {
      fired.current = true;
      onMove(b);
    }, HOLD_MS);
  };
  const handleDrag = (e: React.PointerEvent) => {
    if (!start.current) return;
    if (
      Math.abs(e.clientX - start.current.x) > MOVE_TOLERANCE ||
      Math.abs(e.clientY - start.current.y) > MOVE_TOLERANCE
    ) {
      clear();
    }
  };
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (fired.current) {
      fired.current = false;
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    onSelect({
      block: b,
      date,
      dayName,
      originRect: {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      },
    });
  };

  // ProReg-style 6px visual breathing gap between consecutive subjects.
  const posStyle = {
    top: `calc(${top} + 3px)`,
    height: `calc(${height} - 6px)`,
    minHeight: "22px",
  };
  const compactTile = durationMin <= 60;
  const showTime = durationMin > 60 || (!multiPlan && durationMin >= 60);
  const clampClass =
    durationMin < 90
      ? "line-clamp-1"
      : durationMin < 110 && multiPlan
        ? "md:line-clamp-2"
        : "md:line-clamp-3";
  // 2.4: every tile transitions dim/focus color changes smoothly —
  // transform, opacity AND background/border colors, 180ms ease-enter.
  const tileMotion =
    "cursor-pointer touch-manipulation select-none transition-[transform,opacity,background-color,border-color] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]";

  // CLASS block (subject color-coded; tap smoothly enlarges to show full title, subject color & timetable link)
  if (b.kind === "class") {
    const classTone = b.courseColor ? getCourseColor(b.courseColor) : null;
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={`${b.title}, ${dayName}, class — tap to view details`}
        className={cn(
          "absolute inset-x-[3px] flex flex-col justify-between overflow-hidden rounded-[10px] px-1.5 py-1 text-left md:inset-x-[4px] md:px-2 md:py-1.5",
          tileMotion,
          dimClass
            ? "border border-dashed border-class bg-transparent text-muted opacity-45"
            : classTone
              ? "border border-b-2 text-deep-navy hover:brightness-[0.97]"
              : "border border-class-lip border-b-2 bg-class text-deep-navy hover:brightness-[0.97]",
          isSelected && "opacity-30 scale-[0.97]",
        )}
        style={
          !dimClass && classTone
            ? {
                ...posStyle,
                backgroundColor: classTone.surface,
                borderColor: classTone.border,
                borderLeftWidth: 3,
                borderLeftColor: classTone.bar,
              }
            : posStyle
        }
        title={`${b.title} (${formatHhmm(b.start)}–${formatHhmm(b.end)})`}
      >
        <span
          className={cn(
            "line-clamp-3 break-words text-[9.5px] font-semibold leading-[1.2] md:text-[10.5px]",
            clampClass,
          )}
        >
          {b.title}
        </span>
        {showTime ? (
          <span
            className={cn(
              "mt-auto truncate font-mono text-[8.5px] tabular",
              dimClass ? "text-muted" : !classTone && "text-class-time",
              wideCard ? "block" : "hidden md:block",
            )}
            style={
              !dimClass && classTone ? { color: classTone.accent } : undefined
            }
          >
            {compactBlockTime(b.start, b.end)}
          </span>
        ) : null}
      </button>
    );
  }

  // BUSY block
  if (b.kind === "busy") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={`${b.title}, ${dayName}, busy — tap to view details`}
        className={cn(
          "absolute inset-x-[3px] flex flex-col justify-between overflow-hidden rounded-[10px] border-2 border-line bg-track px-1.5 py-1 text-left hover:border-secondary md:inset-x-[4px] md:px-2 md:py-1.5",
          tileMotion,
          isSelected && "opacity-30 scale-[0.97]",
        )}
        style={posStyle}
        title={`${b.title} (${formatHhmm(b.start)}–${formatHhmm(b.end)})`}
      >
        <span className="line-clamp-2 break-words text-[9.5px] font-medium leading-[1.2] text-muted md:text-[10px]">
          {b.title}
        </span>
      </button>
    );
  }

  // DONE block
  if (b.kind === "done") {
    return (
      <button
        type="button"
        onPointerDown={handleDown}
        onPointerMove={handleDrag}
        onPointerUp={clear}
        onPointerLeave={clear}
        onPointerCancel={clear}
        onContextMenu={(e) => e.preventDefault()}
        onClick={handleClick}
        aria-label={`${b.title}, ${dayName}, done — tap to expand, hold to move`}
        title={`${b.title} (Done · ${formatHhmm(b.start)}–${formatHhmm(b.end)})`}
        className={cn(
          "absolute inset-x-[3px] flex flex-col justify-between overflow-hidden rounded-[10px] border-2 border-line bg-track px-1.5 py-1 text-left hover:border-secondary md:inset-x-[4px] md:px-2 md:py-1.5",
          tileMotion,
          dimmed && "opacity-20",
          isSelected && "opacity-30 scale-[0.97]",
        )}
        style={posStyle}
      >
        <span
          className={cn(
            "line-clamp-2 break-words text-[9.5px] font-medium leading-[1.2] text-muted line-through md:text-[10.5px]",
            clampClass,
          )}
        >
          {b.title}
        </span>
        <span
          className="absolute bottom-1.5 right-1.5 h-[5px] w-[5px] rounded-full bg-primary md:hidden"
          aria-hidden="true"
        />
        {showTime ? (
          <span
            className={cn(
              "mt-auto truncate font-mono text-[8.5px] tabular text-muted/80",
              wideCard ? "block" : "hidden md:block",
            )}
          >
            {compactBlockTime(b.start, b.end)}
          </span>
        ) : null}
      </button>
    );
  }

  const token = getCourseColor(b.courseColor as CourseColorKey | undefined);

  // HERO block (filled primary + crisp course dot so Next Up stays unmistakable)
  if (b.kind === "hero") {
    return (
      <button
        type="button"
        onPointerDown={handleDown}
        onPointerMove={handleDrag}
        onPointerUp={clear}
        onPointerLeave={clear}
        onPointerCancel={clear}
        onContextMenu={(e) => e.preventDefault()}
        onClick={handleClick}
        aria-label={`${b.title}, ${dayName}, next up — tap to expand, hold to move`}
        title={`Next up: ${b.title} (${formatHhmm(b.start)}–${formatHhmm(b.end)})`}
        className={cn(
          "absolute inset-x-[3px] z-10 flex flex-col justify-between overflow-hidden rounded-[10px] bg-primary text-left hover:bg-navy md:inset-x-[4px]",
          compactTile
            ? "px-1.5 py-0.5 md:px-2 md:py-1"
            : "px-1.5 py-1 md:px-2 md:py-1.5",
          tileMotion,
          dimmed && "opacity-25",
          isSelected && "opacity-30 scale-[0.97]",
        )}
        style={posStyle}
      >
        <span className="flex flex-col gap-0.5">
          {multiPlan && b.courseTag ? (
            <span className="flex items-center gap-1 truncate font-mono text-[7.5px] font-semibold uppercase tracking-wide text-[var(--label-on-primary)] md:text-[8.5px]">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: token.surface }}
                aria-hidden="true"
              />
              <span className="truncate">{b.courseTag}</span>
            </span>
          ) : null}
          <span
            className={cn(
              "line-clamp-3 break-words text-[9.5px] font-semibold leading-[1.2] text-white md:text-[10.5px]",
              clampClass,
            )}
          >
            {b.title}
          </span>
        </span>
        {showTime ? (
          <span
            className={cn(
              "mt-auto truncate font-mono text-[8.5px] tabular text-[var(--label-on-primary)]",
              wideCard ? "block" : "hidden md:block",
            )}
          >
            {compactBlockTime(b.start, b.end, true)}
          </span>
        ) : null}
      </button>
    );
  }

  // PLANNED SESSION: restrained Notion/Cron-style 3px colored left bar + ultra-soft tint
  return (
    <button
      type="button"
      onPointerDown={handleDown}
      onPointerMove={handleDrag}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => e.preventDefault()}
      onClick={handleClick}
      aria-label={`${b.title}, ${dayName} — tap to expand, hold to move`}
      title={`${b.courseTag ? `${b.courseTag}: ` : ""}${b.title} (${formatHhmm(b.start)}–${formatHhmm(b.end)})`}
      className={cn(
        "absolute inset-x-[3px] flex flex-col justify-between overflow-hidden rounded-[10px] border-2 text-left hover:brightness-[0.97] md:inset-x-[4px]",
        compactTile
          ? "px-1.5 py-0.5 md:px-2 md:py-1"
          : "px-1.5 py-1 md:px-2 md:py-1.5",
        tileMotion,
        dimmed && "opacity-20",
        isSelected && "opacity-30 scale-[0.97]",
      )}
      style={{
        ...posStyle,
        backgroundColor: token.surface,
        borderColor: token.border,
        borderLeftWidth: 3,
        borderLeftColor: token.bar,
      }}
    >
      <span className={cn("flex flex-col", compactTile ? "gap-0" : "gap-0.5")}>
        {multiPlan && b.courseTag ? (
          <span
            className="block truncate font-mono text-[7.5px] font-semibold uppercase leading-[1.1] tracking-wide md:text-[8.5px]"
            style={{ color: token.accent }}
          >
            {b.courseTag}
          </span>
        ) : null}
        <span
          className={cn(
            "break-words text-[9.5px] font-semibold leading-[1.15] text-deep-navy md:text-[10.5px]",
            compactTile ? "line-clamp-1" : "line-clamp-3",
            clampClass,
          )}
        >
          {b.title}
        </span>
      </span>
      {showTime ? (
        <span
          className={cn(
            "mt-auto truncate font-mono text-[8.5px] tabular text-muted",
            wideCard ? "block" : "hidden md:block",
          )}
        >
          {compactBlockTime(b.start, b.end)}
        </span>
      ) : null}
    </button>
  );
}
