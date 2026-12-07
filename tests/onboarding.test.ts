import { describe, expect, it } from "vitest";
import {
  onboardingStatus,
  shouldShowOnboarding,
} from "@/lib/onboarding";
import type { TimetableData } from "@/lib/schedule/types";

const timetable: TimetableData = {
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 4,
  breakMinutes: 0,
  preferredTime: null,
  classes: [{ id: "c1", day: 0, start: "09:00", end: "11:00", name: "Class" }],
  daysOff: [],
  busy: [],
};

describe("onboarding", () => {
  it("shows for a brand-new user with nothing done", () => {
    const status = onboardingStatus({
      timetable: null,
      planCount: 0,
      interacted: false,
      dismissed: false,
    });
    expect(status.show).toBe(true);
    expect(status.complete).toBe(false);
    expect(status.steps.map((s) => s.done)).toEqual([false, false, false]);
    expect(
      shouldShowOnboarding({ timetable: null, planCount: 0, interacted: false, dismissed: false }),
    ).toBe(true);
  });

  it("a skipped timetable still counts as having one", () => {
    const skipped: TimetableData = { ...timetable, classes: [], skipped: true };
    const status = onboardingStatus({
      timetable: skipped,
      planCount: 0,
      interacted: false,
      dismissed: false,
    });
    expect(status.hasTimetable).toBe(true);
    expect(status.steps[0].done).toBe(true);
  });

  it("each milestone completes independently", () => {
    const mid = onboardingStatus({
      timetable,
      planCount: 1,
      interacted: false,
      dismissed: false,
    });
    expect(mid.steps.map((s) => s.done)).toEqual([true, true, false]);
    expect(mid.complete).toBe(false);
    expect(mid.show).toBe(true);

    const done = onboardingStatus({
      timetable,
      planCount: 1,
      interacted: true,
      dismissed: false,
    });
    expect(done.steps.every((s) => s.done)).toBe(true);
    expect(done.complete).toBe(true);
    expect(done.show).toBe(false);
  });

  it("hides once dismissed, even when steps are incomplete", () => {
    const status = onboardingStatus({
      timetable: null,
      planCount: 0,
      interacted: false,
      dismissed: true,
    });
    expect(status.show).toBe(false);
    expect(status.complete).toBe(false);
  });

  it("incomplete steps point to the right place", () => {
    const status = onboardingStatus({
      timetable: null,
      planCount: 0,
      interacted: false,
      dismissed: false,
    });
    expect(status.steps[0].href).toBe("/timetable");
    expect(status.steps[1].href).toBe("/start");
    // The third step completes in-app (tap a block).
    expect(status.steps[2].href).toBeNull();
    expect(status.steps[2].done).toBe(false);
  });

  it("auto-completes step 3 when the user already has a ticked session", () => {
    const status = onboardingStatus({
      timetable,
      planCount: 1,
      hasDoneSession: true,
      interacted: false,
      dismissed: false,
    });
    expect(status.hasInteracted).toBe(true);
    expect(status.complete).toBe(true);
    expect(status.show).toBe(false);
  });
});
