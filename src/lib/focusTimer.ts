// Pure focus-timer math (W-F2): no React. The localStorage helpers are
// thin and guarded; every computation is pure and unit tested.
//
// A focus session tracks one plan session. Time is measured in ACTIVE
// milliseconds (paused time excluded), and the work/break cycle (50/10
// or 25/5) is walked from the elapsed active time, so pausing, reloading
// and clock drift never corrupt the countdown.

import { fromMinutes, toMinutes } from "@/lib/schedule/time";
import type { Busy, Hhmm, PlanData, YMD } from "@/lib/schedule/types";

export interface FocusPreset {
  work: number;
  break: number;
}

export const FOCUS_PRESETS = {
  "50/10": { work: 50, break: 10 },
  "25/5": { work: 25, break: 5 },
} as const;

export type FocusPresetKey = keyof typeof FOCUS_PRESETS;

export interface FocusState {
  planId: string;
  stepId: string;
  sessionId: string;
  /** Planned session length in minutes (extendable via +30m). */
  durationMin: number;
  preset: FocusPresetKey;
  /** Epoch ms when the timer first started. */
  startedAtMs: number;
  /** Epoch ms of the current pause, or null while running. */
  pausedAtMs: number | null;
  /** Total paused milliseconds accumulated so far. */
  pausedTotalMs: number;
}

const STORAGE_KEY = "plandulu-focus-v1";

export function saveFocusState(state: FocusState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode / storage disabled: the timer keeps working in memory.
  }
}

export function loadFocusState(): FocusState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FocusState>;
    if (
      typeof parsed.planId !== "string" ||
      typeof parsed.stepId !== "string" ||
      typeof parsed.sessionId !== "string" ||
      typeof parsed.startedAtMs !== "number"
    ) {
      return null;
    }
    return {
      planId: parsed.planId,
      stepId: parsed.stepId,
      sessionId: parsed.sessionId,
      durationMin: typeof parsed.durationMin === "number" ? parsed.durationMin : 50,
      preset: parsed.preset === "25/5" ? "25/5" : "50/10",
      startedAtMs: parsed.startedAtMs,
      pausedAtMs: typeof parsed.pausedAtMs === "number" ? parsed.pausedAtMs : null,
      pausedTotalMs: typeof parsed.pausedTotalMs === "number" ? parsed.pausedTotalMs : 0,
    };
  } catch {
    return null;
  }
}

export function clearFocusState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Active (non-paused) milliseconds elapsed since the timer started. */
export function elapsedActiveMs(state: FocusState, nowMs: number): number {
  const end = state.pausedAtMs ?? nowMs;
  return Math.max(0, end - state.startedAtMs - state.pausedTotalMs);
}

export function pauseFocus(state: FocusState, nowMs: number): FocusState {
  if (state.pausedAtMs !== null) return state;
  return { ...state, pausedAtMs: nowMs };
}

export function resumeFocus(state: FocusState, nowMs: number): FocusState {
  if (state.pausedAtMs === null) return state;
  const extra = Math.max(0, nowMs - state.pausedAtMs);
  return { ...state, pausedAtMs: null, pausedTotalMs: state.pausedTotalMs + extra };
}

export interface FocusPhase {
  phase: "work" | "break";
  secondsIntoPhase: number;
  secondsLeftInPhase: number;
  /** Net work seconds accumulated (breaks excluded). */
  workSecondsDone: number;
  /** Seconds of planned work left in the whole session. */
  workSecondsLeft: number;
  /** Zero-based index of the current work block. */
  cycleIndex: number;
}

/** Walk the work/break cycle for the elapsed active time. */
export function focusClock(
  state: FocusState,
  nowMs: number,
  preset: FocusPreset,
): FocusPhase {
  const activeSec = Math.floor(elapsedActiveMs(state, nowMs) / 1000);
  const workSec = preset.work * 60;
  const breakSec = preset.break * 60;
  const cycleSec = workSec + breakSec;
  const cycleIndex = Math.floor(activeSec / cycleSec);
  const pos = activeSec % cycleSec;
  const workDone = cycleIndex * workSec + Math.min(pos, workSec);
  if (pos < workSec) {
    return {
      phase: "work",
      secondsIntoPhase: pos,
      secondsLeftInPhase: workSec - pos,
      workSecondsDone: workDone,
      workSecondsLeft: Math.max(0, state.durationMin * 60 - workDone),
      cycleIndex,
    };
  }
  return {
    phase: "break",
    secondsIntoPhase: pos - workSec,
    secondsLeftInPhase: breakSec - (pos - workSec),
    workSecondsDone: workDone,
    workSecondsLeft: Math.max(0, state.durationMin * 60 - workDone),
    cycleIndex,
  };
}

/** "25:07" from seconds. */
export function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

const snap15 = (min: number) => Math.max(15, Math.floor(min / 15) * 15);

export interface PartialResult {
  data: PlanData;
  /** "done": the whole session was logged. "split": the logged part stays
   * done in place and the remainder goes back to the re-planner. */
  mode: "done" | "split";
  /** Minutes actually credited (snapped to 15-minute increments). */
  creditedMin: number;
}

/**
 * W-F2: log work on one session.
 * - completedMinutes + extraMinutes (overtime) are snapped to 15-minute
 *   increments.
 * - Logging the whole session marks it done.
 * - A partial log SPLITS the session: the logged part stays in place as a
 *   done session and the remainder is removed from the plan — the next
 *   re-plan reschedules those hours into free time (the scheduler's
 *   partly-done-step semantics already handle this).
 */
export function applyPartialProgress(
  plan: PlanData,
  sessionId: string,
  completedMinutes: number,
  extraMinutes = 0,
): PartialResult {
  const totalLogged = Math.max(0, Math.round(completedMinutes)) + Math.max(0, Math.round(extraMinutes));
  const creditedMin = snap15(totalLogged);

  const data: PlanData = {
    ...plan,
    steps: plan.steps.map((step) => {
      const idx = step.sessions.findIndex((s) => s.id === sessionId);
      if (idx === -1) return step;
      const session = step.sessions[idx];
      const startMin = toMinutes(session.start);
      const endMin = toMinutes(session.end);
      const sessionMin = Math.max(1, endMin - startMin);
      if (creditedMin >= sessionMin) {
        // Full coverage: done, extended when overtime was logged.
        const doneEndMin = Math.max(endMin, startMin + creditedMin);
        return {
          ...step,
          sessions: step.sessions.map((s) =>
            s.id === sessionId
              ? { ...s, done: true, end: fromMinutes(doneEndMin) }
              : s,
          ),
        };
      }
      // Partial: shrink the session to the logged part and mark it done.
      return {
        ...step,
        sessions: step.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                done: true,
                end: fromMinutes(startMin + creditedMin),
              }
            : s,
        ),
      };
    }),
  };

  return {
    data,
    mode: creditedMin >= 1 && creditedMin < snapSessionMin(plan, sessionId) ? "split" : "done",
    creditedMin,
  };
}

function snapSessionMin(plan: PlanData, sessionId: string): number {
  for (const step of plan.steps) {
    const session = step.sessions.find((s) => s.id === sessionId);
    if (session) {
      return Math.max(1, toMinutes(session.end) - toMinutes(session.start));
    }
  }
  return 0;
}

/**
 * W-F2 "Push rest of today": a one-off busy block covering
 * [now, studyWindowEnd] so re-planning moves the rest of today's work
 * to another day.
 */
export function buildPushTodayBlock(
  nowYmd: YMD,
  nowHhmm: Hhmm,
  studyWindowEnd: Hhmm,
): Busy {
  const end =
    studyWindowEnd > nowHhmm ? studyWindowEnd : nowHhmm;
  return {
    id: `push-${nowYmd}-${nowHhmm.replace(":", "")}`,
    date: nowYmd,
    start: nowHhmm,
    end,
    note: "Pushed rest of today",
  };
}
