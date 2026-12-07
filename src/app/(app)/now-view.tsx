"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Flame,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { assignPlanColors, getCourseColor } from "@/lib/courseColors";
import { daysBetween, formatHhmm, formatYMD, weekday } from "@/lib/dates";
import {
  dayTimeline,
  formatGapMinutes,
  freeGaps,
  hhmmToMinutes,
  mergeDayTimelines,
  type DayTimeline,
  type FreeGap,
  type TimelineBlock,
} from "@/lib/nowView";
import {
  catchUpSummary,
  findWorkAheadCandidate,
  pullSessionIntoGap,
  studyMomentum,
  tomorrowPreview,
  upcomingDeadlines,
  type WorkAheadCandidate,
} from "@/lib/nowDeck";
import { moveSession } from "@/lib/schedule/move";
import { replanAllPlans, planShortLabel } from "@/lib/schedule/multiPlan";
import { schedule } from "@/lib/schedule/schedule";
import { progressByDeliverable } from "@/lib/planView";
import { busyIssues, defaultTimetable } from "@/lib/timetableValidation";
import { loadTimetable, saveTimetable } from "@/lib/storage/timetableRepo";
import {
  applyPartialProgress,
  buildPushTodayBlock,
  clearFocusState,
  focusClock,
  formatCountdown,
  loadFocusState,
  pauseFocus,
  resumeFocus,
  saveFocusState,
  FOCUS_PRESETS,
  type FocusPresetKey,
  type FocusState,
} from "@/lib/focusTimer";
import { createClient } from "@/lib/supabase/client";
import { loadUserPrefs } from "@/lib/userPrefs";
import { markOnboardingInteracted } from "@/lib/onboarding";
import { useRevalidateOnForeground } from "@/lib/useRevalidateOnForeground";
import GettingStartedCard from "./getting-started-card";
import ProgressBar from "./progress-bar";
import { QuickGuideTrigger } from "./quick-guide-sheet";
import type {
  Busy,
  Deliverable,
  PlanData,
  TimetableData,
} from "@/lib/schedule/types";
import { loadAllPlans, updatePlan } from "@/lib/storage/planRepo";
import { runOptimistic } from "@/lib/storage/optimistic";
import StepSheet from "./step-sheet";

// The Now screen (Figma R2 + R8 Empty State + F2 Focus Timer + R9 Step Sheet):
// Event-driven chronological day timeline with a synchronized single-line
// mono time gutter — eliminates vertical clipping of the Next Up hero card
// and prevents the now-line from colliding with class/session titles.
// All data is computed dynamically from real plans + timetable.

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

export interface NowPlanDoc {
  id: string;
  title: string;
  data: PlanData;
}

export interface NowInitial {
  plans: NowPlanDoc[];
  timetable: TimetableData | null;
}

function daysLeftLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `${days}d left`;
}

const minuteToHhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Compact single-line gutter label: 540 -> "9 AM", 810 -> "1:30", 1230 -> "8:30". */
function gutterTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const suffix = h < 12 ? "AM" : "PM";
  if (m === 0) return `${h12} ${suffix}`;
  return `${h12}:${String(m).padStart(2, "0")}`;
}

function timeRange(b: TimelineBlock): string {
  return `${formatHhmm(b.start)} – ${formatHhmm(b.end)}`;
}

type FeedItem =
  | { kind: "block"; sortMin: number; block: TimelineBlock }
  | { kind: "gap"; sortMin: number; gap: FreeGap; nextLabel: string | null }
  | { kind: "now"; sortMin: number; nowMin: number };

export default function NowView({
  plans: initialPlans,
  timetable: initialTimetable,
}: {
  plans: NowPlanDoc[];
  timetable: TimetableData | null;
}) {
  const [docs, setDocs] = useState(initialPlans);
  const [filter, setFilter] = useState<"all" | string>("all");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [clock, setClock] = useState<{ today: string; now: string } | null>(
    null,
  );
  // F2: focus timer (persisted in localStorage across reloads).
  const [focus, setFocus] = useState<FocusState | null>(null);
  const [focusLoaded, setFocusLoaded] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const [confirmPush, setConfirmPush] = useState(false);
  const [timetable, setTimetable] = useState(initialTimetable);
  // R9: Deliverable Step Sheet triggered from Next Up hero deliverable pill.
  const [sheetTarget, setSheetTarget] = useState<{
    planId: string;
    deliverableId: string;
  } | null>(null);

  // 1.7: returning to the foreground silently refetches plans + timetable
  // (the PWA may have sat in the background while data changed elsewhere).
  // Never while a mutation is in flight, so optimistic state is not
  // clobbered — the hook also swallows any fetch error.
  useRevalidateOnForeground(async () => {
    if (busy) return;
    const supabase = createClient();
    const [freshPlans, freshTimetable] = await Promise.all([
      loadAllPlans(supabase).catch(() => null),
      loadTimetable(supabase).catch(() => null),
    ]);
    if (freshPlans) setDocs(freshPlans);
    if (freshTimetable) setTimetable(freshTimetable);
  });

  useEffect(() => {
    void Promise.resolve().then(() => {
      setFocus(loadFocusState());
      setFocusTick(Date.now());
      setFocusLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!focus) return;
    const timer = setInterval(() => setFocusTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [focus]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setClock({ today: todayInMalaysia(), now: nowHhmmInMalaysia() });
    });
    const timer = setInterval(() => {
      setClock({ today: todayInMalaysia(), now: nowHhmmInMalaysia() });
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const visiblePlans = useMemo(
    () => (filter === "all" ? docs : docs.filter((p) => p.id === filter)),
    [docs, filter],
  );

  const planColors = useMemo(() => assignPlanColors(docs), [docs]);

  const planTags = useMemo(
    () =>
      docs.map((p, i) => ({
        id: p.id,
        // 2.2: the student's custom short label wins over the course code.
        label: planShortLabel(p.title, p.data),
        variant: (i % 2 === 0 ? "tinted" : "outlined") as "tinted" | "outlined",
        color: planColors.get(p.id),
      })),
    [docs, planColors],
  );

  // ---- Today Command Deck (pure logic from src/lib/nowDeck.ts) ----
  const catchUp = useMemo(
    () => (clock ? catchUpSummary(docs, clock.today) : null),
    [docs, clock],
  );
  const momentum = useMemo(
    () => (clock ? studyMomentum(docs, clock.today) : null),
    [docs, clock],
  );
  const radar = useMemo(
    () => (clock ? upcomingDeadlines(docs, clock.today, 4) : []),
    [docs, clock],
  );
  const tomorrow = useMemo(
    () => (clock ? tomorrowPreview(docs, timetable, clock.today) : null),
    [docs, timetable, clock],
  );

  /** Compact hour label for the momentum tiles: 90 -> "1.5h", 0 -> "0h". */
  const fmtHours = useCallback(
    (min: number) =>
      min === 0 ? "0h" : `${Math.round((min / 60) * 10) / 10}h`,
    [],
  );

  // 2.2: "+ Work ahead" — pull a fitting future session into a free gap
  // on today, persisted optimistically with an Undo toast.
  function workAhead(candidate: WorkAheadCandidate) {
    if (busy || !clock) return;
    const plan = docs.find((p) => p.id === candidate.planId);
    if (!plan) return;
    const before = plan.data;
    const next = pullSessionIntoGap(
      before,
      candidate.stepId,
      candidate.sessionId,
      clock.today,
      minuteToHhmm(candidate.targetStart),
      minuteToHhmm(candidate.targetEnd),
    );
    const startLabel = formatHhmm(minuteToHhmm(candidate.targetStart));
    const endLabel = formatHhmm(minuteToHhmm(candidate.targetEnd));
    toast.success(
      `Pulled '${candidate.title}' into today (${startLabel}–${endLabel})`,
      {
        action: {
          label: "Undo",
          onClick: () => void applyToPlan(candidate.planId, before, next),
        },
      },
    );
    void applyToPlan(candidate.planId, next, before);
  }

  // Catch-Up alert: "Re-plan into free time" — re-plans ALL plans with
  // every other plan's sessions reserved, persists, and offers Undo.
  async function handleCatchUpReplan() {
    if (!clock || busy || docs.length === 0) return;
    const prevDocs = docs;
    const result = replanAllPlans({
      plans: docs,
      timetable,
      today: clock.today,
      now: clock.now,
    });
    setDocs((prev) =>
      prev.map((p) => {
        const replanned = result.plans.find((r) => r.id === p.id);
        return replanned ? { ...p, data: replanned.data } : p;
      }),
    );
    setBusy(true);
    try {
      const supabase = createClient();
      await Promise.all(
        result.plans.map((r) => updatePlan(supabase, r.id, r.data)),
      );
      toast.success("Everything re-planned into your free time", {
        action: {
          label: "Undo",
          onClick: () => {
            setDocs(prevDocs);
            void Promise.all(
              prevDocs.map((p) =>
                updatePlan(createClient(), p.id, p.data).catch(() => undefined),
              ),
            );
          },
        },
      });
    } catch {
      setDocs(prevDocs);
      setNote("Could not save the re-plan. Check your connection.");
    }
    setBusy(false);
  }

  // ---- Quick "+ Block busy time" inline form (Command Deck) ----
  const [busyFormOpen, setBusyFormOpen] = useState(false);
  const [busyForm, setBusyForm] = useState({
    start: "19:00",
    end: "20:00",
    note: "",
  });
  const [busyFormError, setBusyFormError] = useState<string | null>(null);

  /** Defaults to the next full hour from now (capped inside the study day). */
  function openBusyForm() {
    const nowMin = clock ? hhmmToMinutes(clock.now) : 19 * 60;
    const startMin = Math.min(21 * 60, Math.ceil(nowMin / 60) * 60);
    setBusyForm({
      start: minuteToHhmm(startMin),
      end: minuteToHhmm(Math.min(22 * 60, startMin + 60)),
      note: "",
    });
    setBusyFormError(null);
    setBusyFormOpen(true);
  }

  function submitQuickBusy() {
    if (!clock) return;
    const errors = busyIssues({
      date: clock.today,
      start: busyForm.start,
      end: busyForm.end,
      note: busyForm.note,
    });
    if (errors.length > 0) {
      setBusyFormError(errors[0].message);
      return;
    }
    setBusyFormError(null);
    void addTodayBusyBlock({
      id: crypto.randomUUID(),
      date: clock.today,
      start: busyForm.start === "" ? null : busyForm.start,
      end: busyForm.end === "" ? null : busyForm.end,
      note: busyForm.note.trim(),
    });
  }

  /** Saves a one-off busy block on today and re-plans everything. */
  async function addTodayBusyBlock(block: Busy) {
    if (!clock || busy) return;
    setBusy(true);
    setNote(null);
    const nextTt: TimetableData = {
      ...(timetable ?? defaultTimetable()),
      busy: [...(timetable?.busy ?? []), block],
    };
    const revertTt = timetable;
    setTimetable(nextTt);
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
      setBusyFormOpen(false);
      toast.success("Busy time blocked — plans re-planned.");
    } catch {
      setTimetable(revertTt);
      setNote("Could not add the busy block. Check your connection.");
    }
    setBusy(false);
  }

  const timeline = useMemo<DayTimeline | null>(() => {
    if (!clock) return null;
    if (docs.length === 0) {
      return dayTimeline({
        steps: [],
        timetable,
        date: clock.today,
        dayOfWeek: weekday(clock.today),
        nowMin: hhmmToMinutes(clock.now),
      });
    }
    const perPlan = docs.map((p) => {
      const tag = planTags.find((t) => t.id === p.id)!;
      return dayTimeline({
        steps: p.data.steps,
        timetable,
        date: clock.today,
        dayOfWeek: weekday(clock.today),
        nowMin: hhmmToMinutes(clock.now),
        plan: tag,
      });
    });
    return mergeDayTimelines(perPlan);
  }, [clock, docs, planTags, timetable]);

  const gaps = useMemo(() => {
    if (!timeline || !clock) return [];
    const from =
      docs.length === 0
        ? timeline.windowStart
        : Math.max(hhmmToMinutes(clock.now), timeline.windowStart);
    return freeGaps(timeline.blocks, from, timeline.windowEnd);
  }, [timeline, clock, docs.length]);

  const stats = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const p of visiblePlans) {
      for (const step of p.data.steps) {
        for (const session of step.sessions) {
          total += 1;
          if (session.done) done += 1;
        }
      }
    }
    const nextDue =
      visiblePlans
        .flatMap((p) => p.data.deliverables.map((d) => d.due_date))
        .filter((d): d is string => d !== null)
        .sort()[0] ?? null;
    return { total, done, nextDue };
  }, [visiblePlans]);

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

  // 2.2: the session id that just ticked to done (drives the tactile
  // check-pop on its badge; cleared after the pop window so initial page
  // loads never animate already-done rows — no gratuitous mount motion).
  const [lastTickedId, setLastTickedId] = useState<string | null>(null);

  function tickBlock(block: TimelineBlock) {
    if (busy || !block.stepId || !block.planId) return;
    const plan = docs.find((p) => p.id === block.planId);
    if (!plan) return;
    const before = plan.data;
    const nextDone = block.kind !== "done";
    const data: PlanData = {
      ...before,
      steps: before.steps.map((s) =>
        s.id === block.stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) =>
                x.id === block.id ? { ...x, done: !x.done } : x,
              ),
            }
          : s,
      ),
    };
    setNote(null);
    // 3.2: ticking a session completes the third onboarding milestone.
    markOnboardingInteracted();
    if (nextDone) {
      // 2.2: pop the newly checked badge in place.
      setLastTickedId(block.id);
      window.setTimeout(() => setLastTickedId(null), 500);
      // 1.5: actionable Undo reverts the owning plan back to `before`.
      toast.success(`Done: ${block.title}`, {
        action: {
          label: "Undo",
          onClick: () => void applyToPlan(block.planId!, before, data),
        },
      });
    }
    void applyToPlan(block.planId, data, before);
  }

  function toggleSheetStep(stepId: string) {
    if (!sheetTarget || busy) return;
    const plan = docs.find((p) => p.id === sheetTarget.planId);
    if (!plan) return;
    const before = plan.data;
    const data: PlanData = {
      ...before,
      steps: before.steps.map((s) => {
        if (s.id !== stepId) return s;
        const allDone =
          s.sessions.length > 0 ? s.sessions.every((x) => x.done) : s.done;
        const nextDone = !allDone;
        return {
          ...s,
          done: nextDone,
          sessions: s.sessions.map((x) => ({ ...x, done: nextDone })),
        };
      }),
    };
    void applyToPlan(plan.id, data, before);
  }

  // ---- F2: focus timer ----

  // 2.3: the default focus cadence from local preferences.
  const defaultFocusPreset = useMemo(
    () => loadUserPrefs().defaultFocusPreset,
    [],
  );

  function startFocus(block: TimelineBlock) {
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
    setFocus(state);
    saveFocusState(state);
    setFocusTick(Date.now());
  }

  function switchFocusPreset(preset: FocusPresetKey) {
    if (!focus) return;
    const next = { ...focus, preset };
    setFocus(next);
    saveFocusState(next);
  }

  function togglePause() {
    if (!focus) return;
    const next =
      focus.pausedAtMs === null
        ? pauseFocus(focus, Date.now())
        : resumeFocus(focus, Date.now());
    setFocus(next);
    saveFocusState(next);
  }

  function extend30() {
    if (!focus) return;
    const next = { ...focus, durationMin: focus.durationMin + 30 };
    setFocus(next);
    saveFocusState(next);
    toast.success("Added 30 minutes to this session.");
  }

  function endFocus() {
    clearFocusState();
    setFocus(null);
  }

  async function markFocusedDone() {
    if (!focus || busy) return;
    const plan = docs.find((p) => p.id === focus.planId);
    const step = plan?.data.steps.find((s) => s.id === focus.stepId);
    if (!plan || !step) {
      endFocus();
      return;
    }
    const before = plan.data;
    const data: PlanData = {
      ...before,
      steps: before.steps.map((s) =>
        s.id === focus.stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) =>
                x.id === focus.sessionId ? { ...x, done: true } : x,
              ),
            }
          : s,
      ),
    };
    await applyToPlan(plan.id, data, before);
    clearFocusState();
    setFocus(null);
    toast.success(`Completed: ${step.title}`);
  }

  async function logAndReschedule() {
    if (!focus || busy || !clock) return;
    const plan = docs.find((p) => p.id === focus.planId);
    if (!plan) return;
    const clockInfo = focusClock(focus, focusTick, FOCUS_PRESETS[focus.preset]);
    const loggedMin = Math.max(15, Math.floor(clockInfo.workSecondsDone / 60));
    const before = plan.data;
    const partial = applyPartialProgress(before, focus.sessionId, loggedMin);
    const result = schedule({
      deliverables: partial.data.deliverables,
      steps: partial.data.steps,
      timetable,
      today: clock.today,
      now: clock.now,
      bufferDays: partial.data.settings.bufferDays,
    });
    const finalData: PlanData = { ...partial.data, steps: result.steps };
    await applyToPlan(plan.id, finalData, before);
    clearFocusState();
    setFocus(null);
    toast.success(`Logged ${loggedMin}m — remaining work re-planned.`);
  }

  // ---- F2: push rest of today ----

  async function pushRestOfToday() {
    if (!clock || busy) return;
    setConfirmPush(false);
    setBusy(true);
    setNote(null);
    const block = buildPushTodayBlock(
      clock.today,
      clock.now,
      timetable?.studyWindow.end ?? "22:00",
    );
    const nextTimetable: TimetableData = {
      ...(timetable ?? defaultTimetable()),
      busy: [...(timetable?.busy ?? []), block],
    };
    const revert = timetable;
    setTimetable(nextTimetable);
    try {
      await saveTimetable(createClient(), nextTimetable);
      const result = replanAllPlans({
        plans: docs,
        timetable: nextTimetable,
        today: clock.today,
        now: clock.now,
      });
      setDocs((prev) =>
        prev.map((p) => {
          const replanned = result.plans.find((r) => r.id === p.id);
          return replanned ? { ...p, data: replanned.data } : p;
        }),
      );
      await Promise.all(
        result.plans.map((r) => updatePlan(createClient(), r.id, r.data)),
      );
      const lostHours = result.plans.reduce(
        (sum, r) =>
          sum + r.data.steps.reduce((s, st) => s + st.unscheduled_hours, 0),
        0,
      );
      setNote(
        lostHours > 0
          ? `Rest of today pushed. ${Math.round(lostHours * 10) / 10}h did not fit — check Plan details.`
          : null,
      );
      toast.success(
        lostHours > 0
          ? `Rest of today pushed (${Math.round(lostHours * 10) / 10}h short)`
          : "Rest of today pushed and re-planned.",
      );
    } catch {
      setTimetable(revert);
      setNote("Could not push. Check your connection and try again.");
    }
    setBusy(false);
  }

  function moveBlock(block: TimelineBlock) {
    if (busy || !block.stepId || !block.planId || !clock) return;
    const plan = docs.find((p) => p.id === block.planId);
    const step = plan?.data.steps.find((s) => s.id === block.stepId);
    const session = step?.sessions.find((x) => x.id === block.id);
    if (!plan || !step || !session) return;
    const moved = moveSession({
      stepId: block.stepId,
      session,
      steps: plan.data.steps,
      deliverables: plan.data.deliverables,
      timetable,
      today: clock.today,
      now: clock.now,
      bufferDays: plan.data.settings.bufferDays,
    });
    if ("error" in moved) {
      setNote("No free time before the deadline.");
      return;
    }
    const before = plan.data;
    const data: PlanData = {
      ...before,
      steps: before.steps.map((s) =>
        s.id === block.stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) =>
                x.id === block.id ? moved.session : x,
              ),
            }
          : s,
      ),
    };
    toast.success(
      `Moved to ${formatYMD(moved.session.date)} ${formatHhmm(moved.session.start)}.`,
      {
        action: {
          label: "Undo",
          onClick: () => void applyToPlan(block.planId!, before, data),
        },
      },
    );
    void applyToPlan(block.planId, data, before);
  }

  const heroInfo = useMemo(() => {
    if (!timeline?.hero) return null;
    const hero = timeline.hero;
    const plan = docs.find((p) => p.id === hero.planId);
    const step = plan?.data.steps.find((s) => s.id === hero.stepId);
    if (!plan || !step) return null;
    const deliverable = plan.data.deliverables.find(
      (d) => d.id === step.deliverable_id,
    );
    const entry = step.deliverable_id
      ? progressByDeliverable(plan.data.steps).get(step.deliverable_id)
      : undefined;
    const pct =
      entry && entry.totalHours > 0
        ? Math.round((entry.doneHours / entry.totalHours) * 100)
        : null;
    return {
      planId: plan.id,
      deliverableId: deliverable?.id ?? null,
      deliverableName: deliverable?.name ?? null,
      weight: deliverable?.weight_percent ?? null,
      percent: pct,
      badge: deliverable
        ? deliverable.weight_percent !== null
          ? `${deliverable.name} · ${Math.round(deliverable.weight_percent)}%`
          : pct !== null
            ? `${deliverable.name} · ${pct}%`
            : deliverable.name
        : null,
    };
  }, [timeline, docs]);

  const dueInfo = useMemo(() => {
    if (!clock || !stats.nextDue) return null;
    return {
      nextDue: stats.nextDue,
      days: daysBetween(clock.today, stats.nextDue),
    };
  }, [stats.nextDue, clock]);

  const planHref =
    filter !== "all"
      ? `/plan?id=${filter}`
      : docs[0]
        ? `/plan?id=${docs[0].id}`
        : "/plan";
  const hasClasses = timeline?.blocks.some((b) => b.kind === "class") ?? false;
  const nowMin = clock ? hhmmToMinutes(clock.now) : null;

  const headerTitle =
    docs.length === 0
      ? "No plans yet"
      : filter !== "all"
        ? (docs.find((p) => p.id === filter)?.title ?? "Today")
        : docs.length === 1
          ? docs[0].title
          : "Today";

  // Focused session details for F2 Focus Card
  const focusedPlan = focus
    ? docs.find((p) => p.id === focus.planId)
    : undefined;
  const focusedStep = focusedPlan?.data.steps.find(
    (s) => s.id === focus?.stepId,
  );
  const focusedDeliverable = focusedPlan?.data.deliverables.find(
    (d) => d.id === focusedStep?.deliverable_id,
  );
  const focusedSession = focusedStep?.sessions.find(
    (x) => x.id === focus?.sessionId,
  );

  // R9 StepSheet resolved deliverable + steps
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

  // Build chronological timeline feed (blocks + meaningful free gaps + live now-line)
  const feed = useMemo<FeedItem[]>(() => {
    if (!timeline || nowMin === null) return [];
    const items: FeedItem[] = [];
    for (const b of timeline.blocks) {
      items.push({ kind: "block", sortMin: b.startMin, block: b });
    }
    for (const g of gaps) {
      const nextBlock = timeline.blocks.find((b) => b.startMin >= g.endMin);
      const nextLabel =
        nextBlock?.kind === "class"
          ? "class"
          : nextBlock?.kind === "session" || nextBlock?.kind === "hero"
            ? "next session"
            : null;
      items.push({ kind: "gap", sortMin: g.startMin, gap: g, nextLabel });
    }
    // Place the standalone now-line when now is within the day and NOT inside
    // an already-active block (active blocks show an inline "Now" indicator
    // so the line never strikes through text).
    const insideBlock = timeline.blocks.some(
      (b) => nowMin >= b.startMin && nowMin < b.endMin,
    );
    if (
      !insideBlock &&
      nowMin >= timeline.windowStart &&
      nowMin <= timeline.windowEnd &&
      docs.length > 0
    ) {
      items.push({ kind: "now", sortMin: nowMin, nowMin });
    }
    items.sort((a, b) => {
      if (a.sortMin !== b.sortMin) return a.sortMin - b.sortMin;
      const rank = { now: 0, block: 1, gap: 2 };
      return rank[a.kind] - rank[b.kind];
    });
    return items;
  }, [timeline, gaps, nowMin, docs.length]);

  // Largest free gap for R8 empty state teaching card
  const largestGap = useMemo(() => {
    if (gaps.length === 0) return null;
    return gaps.reduce((best, g) =>
      g.endMin - g.startMin > best.endMin - best.startMin ? g : best,
    );
  }, [gaps]);

  // Up next items when Focus Timer (F2) is active
  const upNextWhileFocusing = useMemo(() => {
    if (!timeline || !focus || nowMin === null) return [];
    return timeline.blocks.filter(
      (b) => b.id !== focus.sessionId && b.endMin > nowMin,
    );
  }, [timeline, focus, nowMin]);

  const pctDone =
    stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

  return (
    <section className="flex flex-col">
      {/* R2 / R8: Full-bleed white header strip anchored above the sunlit ivory canvas */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto w-full max-w-2xl px-4 pb-4 pt-5 md:px-6 lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] tabular text-muted">
                {clock ? `${formatYMD(clock.today)} · Today` : "Today"}
              </p>
              <h1 className="mt-1 truncate text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
                {headerTitle}
              </h1>
              {docs.length === 0 ? (
                <p className="mt-1 text-[13px] text-muted">
                  Your classes are ready. Add a brief to fill the gaps.
                </p>
              ) : dueInfo ? (
                <span className="mt-1.5 inline-flex items-center rounded-md bg-primary-surface px-2.5 py-0.5 font-mono text-[11px] font-medium tabular text-primary-ink">
                  Due {formatYMD(dueInfo.nextDue)} ·{" "}
                  {daysLeftLabel(dueInfo.days)}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {docs.length > 0 && !confirmPush ? (
                <button
                  type="button"
                  onClick={() => setConfirmPush(true)}
                  className="hidden h-9 items-center rounded-[8px] border border-line bg-background px-3 text-[12px] font-semibold text-primary-ink transition-colors hover:bg-primary-surface sm:inline-flex"
                >
                  Push rest of today ›
                </button>
              ) : null}
            </div>
          </div>

          {stats.total > 0 && docs.length > 0 ? (
            <div className="mt-4">
              <ProgressBar value={pctDone} />
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="font-mono text-[11.5px] tabular text-muted">
                  {stats.done}/{stats.total} done · {pctDone}%
                </p>
                <div className="flex items-center gap-3">
                  {!confirmPush ? (
                    <button
                      type="button"
                      onClick={() => setConfirmPush(true)}
                      className="text-[12px] font-semibold text-muted transition-colors hover:text-primary sm:hidden"
                    >
                      Push today ›
                    </button>
                  ) : null}
                  <Link
                    href={planHref}
                    className="inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-primary hover:text-deep-navy"
                  >
                    Plan details
                    <ChevronRight size={14} strokeWidth={2.2} aria-hidden />
                  </Link>
                </div>
              </div>
            </div>
          ) : null}

          <div className="pd-collapse" data-open={confirmPush}>
            <div inert={!confirmPush}>
              <div className="mt-3 flex flex-col gap-2.5 rounded-[16px] border-2 border-line bg-background p-3.5 text-[13px]">
                <p className="font-medium text-deep-navy">
                  Push everything after {clock ? formatHhmm(clock.now) : "now"}{" "}
                  today to later days and re-plan?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void pushRestOfToday()}
                    disabled={busy}
                    className="h-11 flex-1 btn-pandan text-[13px] disabled:opacity-50"
                  >
                    Yes, push &amp; re-plan
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPush(false)}
                    className="h-11 btn-outline bg-surface px-4 text-[13px] text-foreground"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-2xl px-4 pb-8 pt-4 md:px-6 lg:max-w-5xl xl:max-w-6xl">
        {/* F2: Focus Mode — replaces timeline with the dedicated countdown workspace */}
        {focus && focusLoaded && clock ? (
          <div className="flex flex-col gap-4">
            <FocusCard
              state={focus}
              nowMs={focusTick}
              title={focusedStep?.title ?? "Focus session"}
              meta={
                focusedSession
                  ? `${formatHhmm(focusedSession.start)} – ${formatHhmm(focusedSession.end)}${
                      focusedDeliverable
                        ? ` · ${focusedDeliverable.name}${
                            focusedDeliverable.weight_percent !== null
                              ? ` (${Math.round(focusedDeliverable.weight_percent)}%)`
                              : ""
                          }`
                        : ""
                    }`
                  : null
              }
              busy={busy}
              onPresetChange={switchFocusPreset}
              onPauseResume={togglePause}
              onExtend={extend30}
              onDone={() => void markFocusedDone()}
              onLog={() => void logAndReschedule()}
              onDismiss={endFocus}
            />

            {upNextWhileFocusing.length > 0 ? (
              <div className="mt-1">
                <p className="mb-2.5 text-[12px] font-semibold text-deep-navy">
                  Up next today
                </p>
                <div className="flex flex-col gap-2">
                  {upNextWhileFocusing.map((b) => (
                    <div
                      key={`${b.kind}-${b.id}`}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-[12px] px-3.5 py-3",
                        b.kind === "class"
                          ? "bg-class text-deep-navy"
                          : "border border-line bg-surface text-foreground",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                        {b.kind === "class" ? `${b.title} (Class)` : b.title}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular text-muted">
                        {timeRange(b)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div
            className={
              docs.length > 0
                ? "lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6"
                : undefined
            }
          >
            {/* LEFT COLUMN: Getting Started, filters, catch-up alert, today's timeline */}
            <div className="min-w-0">
              {/* 3.2: dismissible 3-step Getting-Started checklist — inside left column so desktop Command Deck starts at top */}
              <GettingStartedCard
                timetable={timetable}
                planCount={docs.length}
                hasDoneSession={stats.done > 0}
              />

              {/* Multi-plan filter pills (F1) */}
              {docs.length > 1 ? (
                <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    aria-pressed={filter === "all"}
                    className={cn(
                      "min-h-9 shrink-0 rounded-full px-3.5 text-[12px] font-semibold transition-colors",
                      filter === "all"
                        ? "bg-primary text-white"
                        : "border border-line bg-surface text-muted hover:text-deep-navy",
                    )}
                  >
                    All plans ({docs.length})
                  </button>
                  {planTags.map((t) => {
                    const tone = getCourseColor(t.color);
                    const active = filter === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFilter(active ? "all" : t.id)}
                        aria-pressed={active}
                        className={cn(
                          "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition-colors",
                          active
                            ? "bg-primary text-white"
                            : "border border-line bg-surface text-muted hover:text-deep-navy",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: active ? "#FFFFFF" : tone.bar,
                          }}
                        />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Catch-Up alert (earned Amber only) — surfaces above the
                  timeline whenever overdue work or unscheduled hours exist. */}
              {docs.length > 0 && catchUp?.hasCatchUp ? (
                <div className="mb-4 flex flex-col gap-3 rounded-[16px] border-2 border-[var(--urgent-border)] bg-[var(--urgent-bg)] p-4 text-[var(--urgent-text)]">
                  <p className="text-[13px] font-bold leading-[18px]">
                    {[
                      catchUp.overdueSessions > 0
                        ? `${catchUp.overdueSessions} overdue session${catchUp.overdueSessions === 1 ? "" : "s"}`
                        : null,
                      catchUp.unscheduledHours > 0
                        ? `${catchUp.unscheduledHours}h didn't fit`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-[12px] leading-snug opacity-80">
                    Re-plan shifts everything into your real free time — done
                    sessions stay done.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCatchUpReplan()}
                    disabled={busy}
                    className="inline-flex min-h-11 items-center justify-center self-start rounded-[14px] border-2 border-[var(--urgent-border)] border-b-4 bg-[var(--urgent-bg)] px-4 text-[13px] font-extrabold tracking-[0.01em] transition-[transform,filter,border-bottom-width] duration-100 hover:brightness-[0.98] active:translate-y-[2px] active:border-b-2 disabled:opacity-50"
                  >
                    Re-plan into free time
                  </button>
                </div>
              ) : null}

              {/* Empty state when NO plans AND NO classes today */}
              {docs.length === 0 && !hasClasses ? (
                <div className="relative rounded-[12px] border border-dashed border-secondary bg-surface p-6 text-center">
                  {/* 3.3: on-demand Quick Guide from the empty state. */}
                  <QuickGuideTrigger className="absolute right-3 top-3" />
                  <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-[8px] bg-primary-surface text-primary-ink">
                    <Clock3 size={20} strokeWidth={1.75} />
                  </span>
                  <h2 className="mt-3 text-[16px] font-semibold text-deep-navy">
                    Your day is wide open
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-xs text-[13px] leading-relaxed text-muted">
                    Add your weekly classes in Timetable, or paste an assignment
                    brief and PlanDulu will schedule study sessions backward
                    from the due date.
                  </p>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <Link
                      href="/start"
                      className="inline-flex h-11 items-center justify-center btn-pandan px-5 text-[13.5px]"
                    >
                      Paste a brief
                    </Link>
                    <Link
                      href="/timetable"
                      className="inline-flex h-11 items-center justify-center btn-outline bg-surface px-5 text-[13.5px] text-deep-navy"
                    >
                      Set up timetable
                    </Link>
                  </div>
                </div>
              ) : null}

              {/* Loading skeleton while Malaysian clock initializes */}
              {!clock ? (
                <div
                  className="flex flex-col gap-3"
                  aria-busy="true"
                  aria-label="Loading today's timeline"
                >
                  <div className="h-14 animate-pulse rounded-[16px] border-2 border-line bg-track" />
                  <div className="h-36 animate-pulse rounded-[16px] border-2 border-line bg-track" />
                  <div className="h-16 animate-pulse rounded-[16px] border-2 border-line bg-track" />
                </div>
              ) : null}

              {/* R2 / R8: Event-driven chronological Day Timeline (zero clipping) */}
              {timeline && (docs.length > 0 || hasClasses) ? (
                <div
                  className="flex flex-col"
                  aria-label="Today's schedule timeline"
                >
                  {feed.length === 0 ? (
                    <div className="rounded-[16px] border-2 border-line bg-surface p-5 text-center">
                      <p className="text-[14px] font-semibold text-deep-navy">
                        All clear for today
                      </p>
                      <p className="mt-1 text-[13px] text-muted">
                        Your remaining sessions are scheduled on upcoming days.
                      </p>
                      <Link
                        href={`/week${docs[0] ? `?id=${docs[0].id}` : ""}`}
                        className="mt-3 inline-flex h-10 items-center justify-center rounded-[8px] bg-primary-surface px-4 text-[13px] font-semibold text-primary-ink"
                      >
                        Open Week Canvas ›
                      </Link>
                    </div>
                  ) : (
                    feed.map((item, idx) => {
                      if (item.kind === "now") {
                        return (
                          <div
                            key="now-line"
                            className="grid grid-cols-[50px_minmax(0,1fr)] items-center gap-2 py-2"
                          >
                            <span className="text-right font-mono text-[10px] font-semibold tabular text-primary">
                              {gutterTime(item.nowMin)}
                            </span>
                            <div className="relative flex items-center">
                              <span className="-ml-[5px] h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
                              <span className="h-[2px] flex-1 rounded-full bg-primary" />
                              <span className="ml-1.5 shrink-0 rounded-full bg-primary px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular text-white">
                                {formatHhmm(minuteToHhmm(item.nowMin))}
                              </span>
                            </div>
                          </div>
                        );
                      }

                      if (item.kind === "gap") {
                        const g = item.gap;
                        const mins = g.endMin - g.startMin;
                        const isEmptyHost =
                          docs.length === 0 &&
                          hasClasses &&
                          largestGap !== null &&
                          g.startMin === largestGap.startMin &&
                          g.endMin === largestGap.endMin;

                        return (
                          <div
                            key={`gap-${g.startMin}-${idx}`}
                            className="grid grid-cols-[50px_minmax(0,1fr)] items-start gap-2.5 border-t border-grid pb-2.5 pt-2"
                          >
                            <span className="pt-0.5 text-right font-mono text-[10px] tabular text-faint whitespace-nowrap">
                              {gutterTime(g.startMin)}
                            </span>
                            {isEmptyHost ? (
                              /* R8 Empty State teaching card inside the real free gap (flat, no shadow) */
                              <div className="flex flex-col items-center rounded-[12px] border border-dashed border-secondary bg-surface px-5 py-6 text-center">
                                <p className="font-mono text-[12px] font-semibold tabular text-primary">
                                  {formatGapMinutes(mins)} free between classes
                                  today
                                </p>
                                <p className="mt-1.5 max-w-xs text-[12.5px] leading-relaxed text-muted">
                                  Paste your assignment brief and PlanDulu will
                                  schedule study sessions backward from the due
                                  date into gaps like this.
                                </p>
                                <Link
                                  href="/start"
                                  className="mt-4 inline-flex h-11 items-center justify-center btn-pandan px-6 text-[13.5px]"
                                >
                                  Paste a brief
                                </Link>
                              </div>
                            ) : (
                              <div className="flex min-h-[42px] flex-col justify-center gap-2 rounded-[12px] border border-dashed border-line bg-background/60 px-3 py-2 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
                                <span className="font-mono text-[11px] tabular text-muted">
                                  {item.nextLabel
                                    ? `Free until ${item.nextLabel} · ${formatGapMinutes(mins)}`
                                    : `Free · ${formatGapMinutes(mins)}`}
                                </span>
                                {/* 2.2: pull a fitting future session into
                                  this gap ("+ Work ahead") */}
                                {(() => {
                                  const candidate =
                                    clock && visiblePlans.length > 0
                                      ? findWorkAheadCandidate(
                                          visiblePlans,
                                          clock.today,
                                          g,
                                        )
                                      : null;
                                  if (!candidate) return null;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => workAhead(candidate)}
                                      disabled={busy}
                                      className="inline-flex min-h-9 items-center justify-center gap-1 self-center rounded-[10px] border-2 border-secondary bg-primary-surface px-3 text-[11.5px] font-bold text-primary-ink transition-[filter,transform] duration-[150ms] hover:brightness-[0.98] active:scale-[0.97] disabled:opacity-50 sm:self-auto"
                                    >
                                      <Plus
                                        size={12}
                                        strokeWidth={2.4}
                                        aria-hidden
                                      />
                                      Work ahead
                                    </button>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        );
                      }

                      // Block row
                      const b = item.block;
                      const isHappeningNow =
                        nowMin !== null &&
                        nowMin >= b.startMin &&
                        nowMin < b.endMin;
                      const durationMin = b.endMin - b.startMin;

                      return (
                        <div
                          key={`${b.kind}-${b.planId ?? ""}-${b.id}`}
                          className="grid grid-cols-[50px_minmax(0,1fr)] items-start gap-2.5 border-t border-grid pb-2.5 pt-2"
                        >
                          <span
                            className={cn(
                              "pt-1 text-right font-mono text-[10px] tabular whitespace-nowrap",
                              isHappeningNow
                                ? "font-semibold text-primary"
                                : "text-faint",
                            )}
                          >
                            {gutterTime(b.startMin)}
                          </span>

                          <TimelineBlockCard
                            block={b}
                            durationMin={durationMin}
                            isHappeningNow={isHappeningNow}
                            nowLabel={clock ? formatHhmm(clock.now) : null}
                            heroInfo={b.kind === "hero" ? heroInfo : null}
                            multiPlan={docs.length > 1}
                            dimmed={
                              filter !== "all" &&
                              b.planId !== undefined &&
                              b.planId !== filter
                            }
                            busy={busy}
                            popCheck={b.id === lastTickedId}
                            heroEnter={
                              b.kind === "hero" && lastTickedId !== null
                            }
                            onTick={tickBlock}
                            onMove={moveBlock}
                            onStartFocus={startFocus}
                            onOpenDeliverable={
                              heroInfo?.deliverableId
                                ? () =>
                                    setSheetTarget({
                                      planId: heroInfo.planId,
                                      deliverableId: heroInfo.deliverableId!,
                                    })
                                : undefined
                            }
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              ) : null}

              {docs.length > 0 ? (
                <div className="mt-4 flex items-center justify-between border-t border-grid pt-3 text-[12.5px] text-muted">
                  <span>End of today&apos;s plan</span>
                  <Link
                    href={`/week?id=${docs[0].id}`}
                    className="inline-flex items-center gap-0.5 font-semibold text-primary hover:text-deep-navy"
                  >
                    View the week
                    <ChevronRight size={14} strokeWidth={2.2} aria-hidden />
                  </Link>
                </div>
              ) : null}
            </div>

            {/* RIGHT COLUMN: Today's Command Deck — stacks below the
                timeline on mobile/tablet, sticky rail on desktop (lg+). */}
            {docs.length > 0 && clock && momentum && tomorrow ? (
              <aside
                aria-label="Today's command deck"
                className="mt-6 flex flex-col gap-4 lg:sticky lg:top-5 lg:mt-0"
              >
                {/* Study momentum */}
                <section className="rounded-[16px] border-2 border-line bg-surface p-4">
                  <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                    Study momentum
                  </h2>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-[12px] border-2 border-line bg-background p-2.5">
                      <p className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-faint">
                        Today
                      </p>
                      <p className="mt-1 font-mono text-[13.5px] font-bold leading-[18px] tabular text-deep-navy">
                        {fmtHours(momentum.todayDoneMin)}
                        <span className="text-muted">
                          {" "}
                          / {fmtHours(momentum.todayTotalMin)}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-[12px] border-2 border-line bg-background p-2.5">
                      <p className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-faint">
                        This week
                      </p>
                      <p className="mt-1 font-mono text-[13.5px] font-bold leading-[18px] tabular text-deep-navy">
                        {momentum.weekDoneCount}
                        <span className="text-muted">
                          /{momentum.weekTotalCount}
                        </span>
                      </p>
                      <p className="text-[9.5px] leading-none text-muted">
                        sessions
                      </p>
                    </div>
                    <div
                      className={cn(
                        "rounded-[12px] border-2 p-2.5",
                        momentum.streakDays > 0
                          ? "border-secondary bg-primary-surface text-primary-ink"
                          : "border-line bg-track text-muted",
                      )}
                    >
                      <p className="font-mono text-[9.5px] font-semibold uppercase tracking-wider opacity-70">
                        Streak
                      </p>
                      <p className="mt-1 flex items-center gap-1 font-mono text-[13.5px] font-bold leading-[18px] tabular">
                        <Flame
                          size={14}
                          className={
                            momentum.streakDays > 0
                              ? "text-[var(--urgent)]"
                              : "opacity-50"
                          }
                          aria-hidden
                        />
                        {momentum.streakDays}d
                      </p>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[12px] leading-snug text-muted">
                    {momentum.studiedToday
                      ? "Nice — today's streak is locked in"
                      : momentum.streakDays > 0
                        ? `Keep your ${momentum.streakDays}-day streak alive today`
                        : "Finish 1 session to start a streak"}
                  </p>
                </section>

                {/* Upcoming deadlines radar */}
                <section className="rounded-[16px] border-2 border-line bg-surface p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                      Upcoming deadlines
                    </h2>
                    <Link
                      href="/plan"
                      className="text-[12px] font-semibold text-primary hover:text-deep-navy"
                    >
                      All plans ›
                    </Link>
                  </div>
                  <div className="mt-3 flex flex-col gap-2">
                    {radar.length === 0 ? (
                      <p className="text-[12.5px] leading-5 text-muted">
                        No dated deliverables yet.
                      </p>
                    ) : (
                      radar.map((item) => {
                        const tone = getCourseColor(item.courseColor);
                        return (
                          <button
                            key={`${item.planId}-${item.deliverableId}`}
                            type="button"
                            onClick={() =>
                              setSheetTarget({
                                planId: item.planId,
                                deliverableId: item.deliverableId,
                              })
                            }
                            className="flex min-h-11 w-full flex-col gap-1 rounded-[12px] border-2 border-line bg-background px-3 py-2.5 text-left transition-colors hover:border-secondary"
                          >
                            <span className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: tone.bar }}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 truncate text-[13px] leading-[18px] font-semibold text-deep-navy">
                                {item.deliverableName}
                                {item.weightPercent !== null ? (
                                  <span className="font-normal text-muted">
                                    {" "}
                                    ({Math.round(item.weightPercent)}%)
                                  </span>
                                ) : null}
                              </span>
                            </span>
                            <span
                              className={cn(
                                "font-mono text-[11px] leading-[16px] font-medium tabular",
                                item.daysLeft <= 2
                                  ? "text-[var(--urgent)]"
                                  : "text-muted",
                              )}
                            >
                              {formatYMD(item.dueDate)} ·{" "}
                              {item.daysLeft < 0
                                ? `${-item.daysLeft}d overdue`
                                : item.daysLeft === 0
                                  ? "due today"
                                  : `${item.daysLeft}d left`}
                              {item.totalSteps > 0
                                ? ` · ${item.doneSteps}/${item.totalSteps} steps`
                                : ""}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* Tomorrow at a glance + quick actions */}
                <section className="rounded-[16px] border-2 border-line bg-surface p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-faint">
                      <CalendarDays size={12} strokeWidth={2} aria-hidden />
                      Tomorrow · {formatYMD(tomorrow.date)}
                    </p>
                    <Link
                      href="/week"
                      className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-primary hover:text-deep-navy"
                    >
                      Week
                      <ChevronRight size={13} strokeWidth={2.2} aria-hidden />
                    </Link>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-[20px] text-muted">
                    {tomorrow.classCount === 0 && tomorrow.sessionCount === 0
                      ? "Wide open tomorrow"
                      : [
                          tomorrow.classCount > 0
                            ? `${tomorrow.classCount} class${tomorrow.classCount === 1 ? "" : "es"}`
                            : null,
                          tomorrow.sessionCount > 0
                            ? `${tomorrow.sessionCount} study session${tomorrow.sessionCount === 1 ? "" : "s"} (${fmtHours(tomorrow.studyMinutes)})`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                  </p>
                  <div className="mt-3 flex flex-col gap-2">
                    {tomorrow.firstClass ? (
                      (() => {
                        const firstTone = tomorrow.firstClass.courseColor
                          ? getCourseColor(tomorrow.firstClass.courseColor)
                          : null;
                        return (
                          <div
                            className="flex items-center justify-between gap-2 rounded-[10px] border border-class-lip border-b-2 bg-class px-3 py-2"
                            style={
                              firstTone
                                ? {
                                    backgroundColor: firstTone.surface,
                                    borderColor: firstTone.border,
                                    borderLeftWidth: 3,
                                    borderLeftColor: firstTone.bar,
                                  }
                                : undefined
                            }
                          >
                            <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-deep-navy">
                              {tomorrow.firstClass.title}
                            </span>
                            <span
                              className="shrink-0 font-mono text-[10.5px] tabular text-class-time"
                              style={
                                firstTone
                                  ? { color: firstTone.accent }
                                  : undefined
                              }
                            >
                              {formatHhmm(tomorrow.firstClass.start)}
                            </span>
                          </div>
                        );
                      })()
                    ) : null}
                    {tomorrow.topSessions.map((s) => {
                      const tone = getCourseColor(s.courseColor);
                      return (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2"
                          style={{
                            backgroundColor: tone.surface,
                            borderColor: tone.border,
                            borderLeftWidth: 3,
                            borderLeftColor: tone.bar,
                          }}
                        >
                          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-deep-navy">
                            {s.title}
                          </span>
                          <span className="shrink-0 font-mono text-[10.5px] tabular text-muted">
                            {formatHhmm(s.start)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick action: + Block busy time (2.5 disclosure) */}
                  <div className="mt-3 border-t border-grid pt-3">
                    <button
                      type="button"
                      onClick={() =>
                        busyFormOpen ? setBusyFormOpen(false) : openBusyForm()
                      }
                      aria-expanded={busyFormOpen}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-[14px] border-2 border-line border-b-4 border-b-[var(--stroke-lip)] bg-surface px-4 text-[12.5px] font-bold tracking-[0.01em] text-deep-navy transition-[transform,filter,border-bottom-width,background-color] duration-100 hover:bg-background active:translate-y-[2px] active:border-b-2"
                    >
                      <Plus size={14} strokeWidth={2.4} aria-hidden />
                      Block busy time
                    </button>
                    <div className="pd-collapse" data-open={busyFormOpen}>
                      <div inert={!busyFormOpen}>
                        <div className="mt-3 flex flex-col gap-2.5">
                          <div className="flex items-center gap-2">
                            <input
                              type="time"
                              value={busyForm.start}
                              onChange={(e) =>
                                setBusyForm({
                                  ...busyForm,
                                  start: e.target.value,
                                })
                              }
                              aria-label="Busy start time"
                              className="h-11 min-w-0 flex-1 rounded-[8px] border-2 border-line bg-surface px-3 font-mono text-[13px] tabular text-deep-navy"
                            />
                            <span className="text-xs text-muted">to</span>
                            <input
                              type="time"
                              value={busyForm.end}
                              onChange={(e) =>
                                setBusyForm({
                                  ...busyForm,
                                  end: e.target.value,
                                })
                              }
                              aria-label="Busy end time"
                              className="h-11 min-w-0 flex-1 rounded-[8px] border-2 border-line bg-surface px-3 font-mono text-[13px] tabular text-deep-navy"
                            />
                          </div>
                          <input
                            type="text"
                            value={busyForm.note}
                            onChange={(e) =>
                              setBusyForm({ ...busyForm, note: e.target.value })
                            }
                            placeholder="What's on? (optional)"
                            maxLength={200}
                            aria-label="Busy note (optional)"
                            className="h-11 w-full rounded-[8px] border-2 border-line bg-surface px-3 text-[13px] text-deep-navy placeholder:text-faint"
                          />
                          {busyFormError ? (
                            <p role="alert" className="text-xs text-danger">
                              {busyFormError}
                            </p>
                          ) : null}
                          <button
                            type="button"
                            onClick={submitQuickBusy}
                            disabled={busy}
                            className="h-11 btn-pandan text-[13px]"
                          >
                            Block &amp; re-plan
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </aside>
            ) : null}
          </div>
        )}

        {note ? (
          <p
            role="alert"
            className="mt-4 rounded-[12px] border border-[var(--urgent-border)] bg-[var(--urgent-bg)] px-3.5 py-2.5 text-[13px] text-[var(--urgent-text)]"
          >
            {note}
          </p>
        ) : null}
      </div>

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
    </section>
  );
}

// ---------------------------------------------------------------------------
// Individual chronological timeline cards (R2)
// ---------------------------------------------------------------------------

function TimelineBlockCard(props: {
  block: TimelineBlock;
  durationMin: number;
  isHappeningNow: boolean;
  nowLabel: string | null;
  heroInfo: { badge: string | null } | null;
  multiPlan: boolean;
  dimmed: boolean;
  busy: boolean;
  /** 2.2: this session just ticked to done (pop its check badge). */
  popCheck: boolean;
  /** 1.8: this hero just took over from a ticked one (rise into place). */
  heroEnter: boolean;
  onTick: (block: TimelineBlock) => void;
  onMove: (block: TimelineBlock) => void;
  onStartFocus: (block: TimelineBlock) => void;
  onOpenDeliverable?: () => void;
}) {
  const {
    block: b,
    durationMin,
    isHappeningNow,
    nowLabel,
    heroInfo,
    multiPlan,
    dimmed,
    busy,
    popCheck,
    heroEnter,
    onTick,
    onMove,
    onStartFocus,
    onOpenDeliverable,
  } = props;
  const tone = getCourseColor(b.courseColor);

  // Captured at mount only: the rise-in plays exactly once — for the hero
  // that takes over during the post-tick window. Later prop flips (another
  // session ticking) never re-animate an unchanged hero card.
  const [heroRiseIn] = useState(heroEnter);

  // 1. NEXT UP HERO CARD (never clips, generous touch targets)
  if (b.kind === "hero") {
    return (
      <div
        className={cn(
          "rounded-[16px] border-2 border-primary-lip border-b-4 bg-primary p-4 text-white transition-opacity",
          heroRiseIn && "pd-hero-in",
          dimmed && "opacity-25",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--label-on-primary)]">
            {isHappeningNow ? (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
            ) : multiPlan ? (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full ring-1 ring-white/40"
                style={{ backgroundColor: tone.bar }}
              />
            ) : null}
            {isHappeningNow && nowLabel ? `Now · ${nowLabel}` : "Next up"}
          </span>
          {heroInfo?.badge ? (
            onOpenDeliverable ? (
              <button
                type="button"
                onClick={onOpenDeliverable}
                className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-[10px] font-medium tabular text-[var(--label-on-primary)] transition-colors hover:bg-white/25"
              >
                {heroInfo.badge} ›
              </button>
            ) : (
              <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-[10px] tabular text-[var(--label-on-primary)]">
                {heroInfo.badge}
              </span>
            )
          ) : null}
        </div>

        <h2 className="mt-2 text-[16px] font-semibold leading-snug text-white">
          {multiPlan && b.courseTag ? (
            <span className="text-[var(--label-on-primary)]">
              {b.courseTag} ·{" "}
            </span>
          ) : null}
          {b.title}
        </h2>
        <p className="mt-1 font-mono text-[11.5px] tabular text-[var(--label-on-primary)]">
          {timeRange(b)} · {formatGapMinutes(durationMin)}
        </p>

        <div className="mt-3.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTick(b)}
            disabled={busy}
            aria-label={`Mark "${b.title}" as done`}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 btn-hero px-3 text-[13px] disabled:opacity-60"
          >
            <Check size={15} strokeWidth={2.5} aria-hidden />
            Mark done
          </button>
          <button
            type="button"
            onClick={() => onMove(b)}
            disabled={busy}
            aria-label={`Move "${b.title}" to the next free slot`}
            className="h-11 rounded-[8px] bg-white/15 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/25 active:scale-[0.98] disabled:opacity-60"
          >
            Move
          </button>
          <button
            type="button"
            onClick={() => onStartFocus(b)}
            disabled={busy}
            aria-label={`Start focus timer for "${b.title}"`}
            title="Start focus timer"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-white/15 text-white transition-colors hover:bg-white/25 active:scale-[0.98] disabled:opacity-60"
          >
            <Play size={15} strokeWidth={2.2} fill="currentColor" aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  // 2. DONE SESSION
  if (b.kind === "done") {
    return (
      <button
        type="button"
        onClick={() => onTick(b)}
        disabled={busy}
        aria-label={`${b.title}, done — tap to mark not done`}
        className={cn(
          "flex min-h-[46px] w-full items-center gap-2.5 rounded-[14px] border-2 border-line bg-track px-3.5 py-2.5 text-left transition-[background-color,border-color,color,opacity] duration-[160ms] hover:border-secondary disabled:opacity-60",
          dimmed && "opacity-25",
        )}
      >
        <span
          className={cn(
            "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-white",
            // 2.2: crisp micro-spring pop on the newly checked badge.
            popCheck && "pd-check-pop",
          )}
          style={{ backgroundColor: tone.bar }}
        >
          <Check size={11} strokeWidth={2.75} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] leading-5 text-muted line-through">
          {b.title}
        </span>
        <span className="shrink-0 font-mono text-[10.5px] tabular text-muted">
          {formatHhmm(b.start)}–{formatHhmm(b.end)}
        </span>
      </button>
    );
  }

  // 3. CLASS BLOCK (subject color-coded with Slate fallback)
  if (b.kind === "class") {
    const classTone = b.courseColor ? getCourseColor(b.courseColor) : null;
    return (
      <div
        className={cn(
          "rounded-[14px] border border-class-lip border-b-2 bg-class px-3.5 py-3 text-deep-navy",
          durationMin >= 120 ? "min-h-[72px]" : "min-h-[58px]",
          isHappeningNow &&
            "ring-2 ring-primary ring-offset-2 ring-offset-background",
        )}
        style={
          classTone
            ? {
                backgroundColor: classTone.surface,
                borderColor: classTone.border,
                borderBottomColor: classTone.border,
                borderLeftWidth: 3,
                borderLeftColor: classTone.bar,
              }
            : undefined
        }
      >
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-deep-navy">
            {b.title}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {isHappeningNow && nowLabel ? (
              <span className="rounded-md bg-primary px-2 py-0.5 font-mono text-[9.5px] font-semibold tabular text-white">
                Now · {nowLabel}
              </span>
            ) : null}
            <span
              className="rounded-md bg-navy/10 px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-deep-navy"
              style={classTone ? { color: classTone.accent } : undefined}
            >
              Class
            </span>
          </div>
        </div>
        <p
          className="mt-1 font-mono text-[11px] tabular text-class-time"
          style={classTone ? { color: classTone.accent } : undefined}
        >
          {timeRange(b)}
        </p>
      </div>
    );
  }

  // 4. ONE-OFF BUSY BLOCK
  if (b.kind === "busy") {
    return (
      <div className="flex min-h-[48px] items-center justify-between gap-2 rounded-[16px] border-2 border-line bg-track px-3.5 py-2.5">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-muted">
          {b.title}
        </span>
        <span className="shrink-0 font-mono text-[10.5px] tabular text-muted">
          {timeRange(b)}
        </span>
      </div>
    );
  }

  // 5. PLANNED SESSION (tap anywhere to tick, 3px course-color accent bar)
  return (
    <button
      type="button"
      onClick={() => onTick(b)}
      disabled={busy}
      aria-label={`Mark "${b.title}" as done`}
      className={cn(
        "flex min-h-[60px] w-full items-center justify-between gap-3 rounded-[14px] border-2 px-3.5 py-3 text-left transition-[transform,background-color,border-color,opacity] duration-[160ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99] disabled:opacity-60",
        dimmed && "opacity-25",
      )}
      style={{
        backgroundColor: tone.surface,
        borderColor: tone.border,
        borderLeftColor: tone.bar,
        borderLeftWidth: "3px",
      }}
    >
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-surface"
        style={{ borderColor: tone.bar }}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold text-deep-navy">
          {multiPlan && b.courseTag ? (
            <span
              className="font-mono text-[11px] font-semibold"
              style={{ color: tone.accent }}
            >
              {b.courseTag} ·{" "}
            </span>
          ) : null}
          {b.title}
        </span>
        <span className="mt-0.5 block font-mono text-[11px] tabular text-muted">
          {timeRange(b)} · {formatGapMinutes(durationMin)}
        </span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// F2: Focus Countdown Card (matches Figma F2)
// ---------------------------------------------------------------------------

function FocusCard(props: {
  state: FocusState;
  nowMs: number;
  title: string;
  meta: string | null;
  busy: boolean;
  onPresetChange: (preset: FocusPresetKey) => void;
  onPauseResume: () => void;
  onExtend: () => void;
  onDone: () => void;
  onLog: () => void;
  onDismiss: () => void;
}) {
  const {
    state,
    nowMs,
    title,
    meta,
    busy,
    onPresetChange,
    onPauseResume,
    onExtend,
    onDone,
    onLog,
    onDismiss,
  } = props;
  const preset = FOCUS_PRESETS[state.preset];
  const clock = focusClock(state, nowMs, preset);
  const elapsedWorkMin = Math.floor(clock.workSecondsDone / 60);
  const nextBreakMin = Math.ceil(clock.secondsLeftInPhase / 60);
  const percent =
    state.durationMin > 0
      ? Math.min(
          100,
          Math.round((clock.workSecondsDone / (state.durationMin * 60)) * 100),
        )
      : 0;
  const sessionDone = clock.workSecondsLeft <= 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-[16px] border-2 border-primary-lip border-b-4 bg-primary p-5 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--label-on-primary)]">
            <span
              className={cn(
                "h-2 w-2 rounded-full transition-colors duration-[160ms]",
                // 2.6: the status dot pulses only while the timer runs;
                // pausing freezes it (reduced-motion drops the pulse).
                state.pausedAtMs === null && clock.phase === "work"
                  ? "animate-pulse bg-emerald-300"
                  : state.pausedAtMs !== null
                    ? "bg-[var(--urgent)]"
                    : "bg-sky-300",
              )}
            />
            {state.pausedAtMs !== null
              ? "Paused"
              : clock.phase === "break"
                ? `Break · ${preset.break}m`
                : `In progress · ${state.preset} breaks`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onPresetChange(state.preset === "50/10" ? "25/5" : "50/10")
              }
              className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-[10px] font-semibold tabular text-[var(--label-on-primary)] transition-colors duration-[150ms] hover:bg-white/25"
              title="Switch Pomodoro cadence"
            >
              {state.preset}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--label-on-primary)] hover:text-white"
            >
              Exit
            </button>
          </div>
        </div>

        <h2 className="mt-3 text-[16px] font-semibold leading-snug text-white">
          {title}
        </h2>
        {meta ? (
          <p className="mt-0.5 font-mono text-[11px] tabular text-[var(--label-on-primary)]">
            {meta}
          </p>
        ) : null}

        <div className="my-5 text-center">
          <div className="font-mono text-[44px] font-bold leading-none tracking-tight tabular text-white">
            {formatCountdown(clock.secondsLeftInPhase)}
          </div>
          <p className="mt-2 font-mono text-[11px] tabular text-[var(--label-on-primary)]">
            {clock.phase === "work"
              ? `${elapsedWorkMin}m completed · next ${preset.break}m break in ${nextBreakMin}m`
              : `Take a ${preset.break}m breather — work resumes automatically`}
          </p>
        </div>

        <ProgressBar
          value={percent}
          fillClassName="bg-white"
          className="bg-white/20"
        />

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onPauseResume}
            disabled={busy}
            className="flex h-11 items-center justify-center gap-1.5 rounded-[8px] bg-white/15 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/25 active:scale-[0.98] disabled:opacity-60"
          >
            {state.pausedAtMs !== null ? (
              <>
                <Play size={14} fill="currentColor" aria-hidden />
                Resume
              </>
            ) : (
              <>
                <Pause size={14} aria-hidden />
                Pause
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDone}
            disabled={busy}
            aria-label="Mark this session as done"
            className="flex h-11 flex-1 items-center justify-center gap-1.5 btn-hero px-3 text-[13px] disabled:opacity-60"
          >
            <Check size={15} strokeWidth={2.5} aria-hidden />
            Mark done
          </button>
          <button
            type="button"
            onClick={onExtend}
            disabled={busy}
            className="flex h-11 items-center justify-center gap-0.5 rounded-[8px] bg-white/15 px-3.5 font-mono text-[12px] font-semibold tabular text-white transition-colors hover:bg-white/25 active:scale-[0.98] disabled:opacity-60"
          >
            <Plus size={13} strokeWidth={2.5} aria-hidden />
            30m
          </button>
        </div>
      </div>

      {/* F2: Dedicated "Need to stop early?" card directly below */}
      <div className="flex items-center justify-between gap-3 rounded-[16px] border-2 border-line bg-surface px-4 py-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-deep-navy">
            Need to stop early?
          </p>
          <p className="text-[11.5px] text-muted">
            Log partial time &amp; reschedule the rest
          </p>
        </div>
        <button
          type="button"
          onClick={onLog}
          disabled={busy || sessionDone}
          className="h-10 shrink-0 rounded-[8px] border border-secondary bg-primary-surface px-3.5 font-mono text-[12px] font-semibold tabular text-primary-ink transition-colors hover:bg-secondary/50 disabled:opacity-50"
        >
          Log {Math.max(15, elapsedWorkMin)}m
        </button>
      </div>
    </div>
  );
}
