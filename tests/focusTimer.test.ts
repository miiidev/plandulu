import { describe, expect, it } from "vitest";
import {
  buildPushTodayBlock,
  elapsedActiveMs,
  focusClock,
  formatCountdown,
  FOCUS_PRESETS,
  applyPartialProgress,
  pauseFocus,
  resumeFocus,
  type FocusState,
} from "@/lib/focusTimer";
import type { PlanData } from "@/lib/schedule/types";

const MIN = 60_000;

function state(overrides: Partial<FocusState> = {}): FocusState {
  return {
    planId: "p1",
    stepId: "p1-s1",
    sessionId: "p1-s1-1",
    durationMin: 120,
    preset: "50/10",
    startedAtMs: 1_000_000,
    pausedAtMs: null,
    pausedTotalMs: 0,
    ...overrides,
  };
}

const plan = (): PlanData => ({
  version: 1,
  source: "ai",
  model: null,
  deliverables: [],
  rubric: [],
  format_requirements: { word_count: null, citation_style: null, other: null },
  warnings: [],
  steps: [
    {
      id: "p1-s1",
      order: 1,
      title: "Library research",
      est_hours: 2,
      linked_criterion: null,
      deliverable_id: null,
      uncertain: false,
      done: false,
      unscheduled_hours: 0,
      sessions: [
        { id: "p1-s1-1", date: "2026-12-10", start: "14:00", end: "16:00", done: false },
      ],
    },
  ],
  settings: { bufferDays: 0 },
});

describe("elapsedActiveMs + pause/resume", () => {
  it("measures active time and ignores paused spans", () => {
    const s = state();
    expect(elapsedActiveMs(s, 1_000_000 + 10 * MIN)).toBe(10 * MIN);
    const paused = pauseFocus(s, 1_000_000 + 6 * MIN);
    expect(elapsedActiveMs(paused, 1_000_000 + 20 * MIN)).toBe(6 * MIN);
    const resumed = resumeFocus(paused, 1_000_000 + 20 * MIN);
    expect(elapsedActiveMs(resumed, 1_000_000 + 30 * MIN)).toBe(16 * MIN);
  });

  it("resume is a no-op while running, pause is a no-op while paused", () => {
    const s = state();
    expect(resumeFocus(s, 2_000_000)).toBe(s);
    const paused = pauseFocus(s, 2_000_000);
    expect(pauseFocus(paused, 3_000_000)).toBe(paused);
  });
});

describe("focusClock", () => {
  it("walks the 50/10 cycle", () => {
    const s = state({ preset: "50/10" });
    // 30 minutes in: work phase, 20 minutes left in the block.
    const at30 = focusClock(s, 1_000_000 + 30 * MIN, FOCUS_PRESETS["50/10"]);
    expect(at30.phase).toBe("work");
    expect(at30.secondsLeftInPhase).toBe(20 * 60);
    expect(at30.workSecondsDone).toBe(30 * 60);
    // 55 minutes in: break phase, 5 minutes into a 10-minute break.
    const at55 = focusClock(s, 1_000_000 + 55 * MIN, FOCUS_PRESETS["50/10"]);
    expect(at55.phase).toBe("break");
    expect(at55.secondsIntoPhase).toBe(5 * 60);
    expect(at55.secondsLeftInPhase).toBe(5 * 60);
    expect(at55.cycleIndex).toBe(0);
    // 60 minutes in: second work block.
    const at60 = focusClock(s, 1_000_000 + 60 * MIN, FOCUS_PRESETS["50/10"]);
    expect(at60.phase).toBe("work");
    expect(at60.cycleIndex).toBe(1);
    expect(at60.secondsIntoPhase).toBe(0);
  });

  it("supports the 25/5 preset", () => {
    const s = state({ preset: "25/5", durationMin: 50 });
    const at26 = focusClock(s, 1_000_000 + 26 * MIN, FOCUS_PRESETS["25/5"]);
    expect(at26.phase).toBe("break");
    expect(at26.secondsIntoPhase).toBe(60);
  });

  it("counts net work seconds toward the session duration", () => {
    const s = state({ durationMin: 50, preset: "50/10" });
    // 50 min elapsed: one full work block done, session remaining 0.
    const at50 = focusClock(s, 1_000_000 + 50 * MIN, FOCUS_PRESETS["50/10"]);
    expect(at50.workSecondsLeft).toBe(0);
  });

  it("excludes paused time from the cycle", () => {
    const s = state();
    const paused = pauseFocus(s, 1_000_000 + 10 * MIN);
    // While paused, elapsed freezes at 10 minutes.
    expect(focusClock(paused, 1_000_000 + 45 * MIN, FOCUS_PRESETS["50/10"]).workSecondsDone).toBe(10 * 60);
    // Resumed at +45 wall-clock minutes: the 35-minute pause is excluded,
    // so only 10 minutes of active work have accumulated.
    const resumed = resumeFocus(paused, 1_000_000 + 45 * MIN);
    const clock = focusClock(resumed, 1_000_000 + 45 * MIN, FOCUS_PRESETS["50/10"]);
    expect(clock.workSecondsDone).toBe(10 * 60);
  });
});

describe("formatCountdown", () => {
  it("formats mm:ss", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(20 * 60)).toBe("20:00");
  });
});

describe("applyPartialProgress", () => {
  it("marks the session done when the full duration is logged", () => {
    const result = applyPartialProgress(plan(), "p1-s1-1", 120);
    expect(result.mode).toBe("done");
    expect(result.data.steps[0].sessions[0].done).toBe(true);
  });

  it("extends the done session when overtime is logged", () => {
    const result = applyPartialProgress(plan(), "p1-s1-1", 120, 30);
    expect(result.mode).toBe("done");
    expect(result.data.steps[0].sessions[0].end).toBe("16:30");
    expect(result.data.steps[0].sessions[0].done).toBe(true);
  });

  it("splits a partial log: logged part done, remainder unscheduled", () => {
    const result = applyPartialProgress(plan(), "p1-s1-1", 50);
    expect(result.mode).toBe("split");
    expect(result.creditedMin).toBe(45); // snapped to 15-minute increments
    const s = result.data.steps[0].sessions[0];
    expect(s.done).toBe(true);
    expect(s.end).toBe("14:45"); // 14:00 + 45m
  });

  it("snaps partial logs down to 15-minute increments", () => {
    const result = applyPartialProgress(plan(), "p1-s1-1", 52);
    expect(result.creditedMin).toBe(45);
  });
});

describe("buildPushTodayBlock", () => {
  it("covers [now, studyWindowEnd] for today", () => {
    const b = buildPushTodayBlock("2026-12-10", "13:38", "22:00");
    expect(b).toEqual({
      id: "push-2026-12-10-1338",
      date: "2026-12-10",
      start: "13:38",
      end: "22:00",
      note: "Pushed rest of today",
    });
  });

  it("guards against an inverted window", () => {
    const b = buildPushTodayBlock("2026-12-10", "23:30", "22:00");
    expect(b.end).toBe("23:30");
  });
});
