import { describe, expect, it } from "vitest";
import {
  applyStudyPreset,
  detectStudyPreset,
  STUDY_PRESETS,
  STUDY_PRESET_KEYS,
} from "@/lib/studyPresets";
import type { TimetableData } from "@/lib/schedule/types";

const base: TimetableData = {
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 4,
  breakMinutes: 0,
  preferredTime: null,
  classes: [{ id: "c1", day: 0, start: "09:00", end: "11:00", name: "Class" }],
  daysOff: ["2026-12-25"],
  busy: [{ id: "b1", date: "2026-12-09", start: "14:00", end: "16:00", note: "Trip" }],
};

describe("studyPresets", () => {
  it("defines the three presets with the specified habits", () => {
    expect(STUDY_PRESET_KEYS).toEqual(["early", "balanced", "night"]);
    expect(STUDY_PRESETS.early).toMatchObject({
      label: "Early bird",
      studyWindow: { start: "08:00", end: "20:00" },
      maxHoursPerDay: 3,
      preferredTime: "morning",
      breakMinutes: 15,
    });
    expect(STUDY_PRESETS.balanced).toMatchObject({
      label: "Balanced",
      studyWindow: { start: "09:00", end: "22:00" },
      maxHoursPerDay: 4,
      preferredTime: "afternoon",
      breakMinutes: 15,
    });
    expect(STUDY_PRESETS.night).toMatchObject({
      label: "Night owl",
      studyWindow: { start: "11:00", end: "23:45" },
      maxHoursPerDay: 4,
      preferredTime: "evening",
      breakMinutes: 15,
    });
  });

  it("applyStudyPreset sets every habit and preserves classes, daysOff, busy", () => {
    const out = applyStudyPreset(base, "night");
    expect(out.studyWindow).toEqual({ start: "11:00", end: "23:45" });
    expect(out.maxHoursPerDay).toBe(4);
    expect(out.preferredTime).toBe("evening");
    expect(out.breakMinutes).toBe(15);
    // Untouched fields pass through exactly.
    expect(out.classes).toBe(base.classes);
    expect(out.daysOff).toBe(base.daysOff);
    expect(out.busy).toBe(base.busy);
    expect(out.skipped).toBe(false);
  });

  it("detectStudyPreset matches exactly after applying any preset", () => {
    for (const key of STUDY_PRESET_KEYS) {
      expect(detectStudyPreset(applyStudyPreset(base, key))).toBe(key);
    }
  });

  it("detectStudyPreset returns null for custom settings", () => {
    expect(detectStudyPreset(base)).toBeNull();
    // One field off is enough to be "custom".
    const almost = applyStudyPreset(base, "balanced");
    expect(detectStudyPreset({ ...almost, maxHoursPerDay: 5 })).toBeNull();
    expect(
      detectStudyPreset({ ...almost, studyWindow: { start: "09:30", end: "22:00" } }),
    ).toBeNull();
    // Old rows (no F7 fields) never match a preset.
    expect(
      detectStudyPreset({ ...almost, preferredTime: null, breakMinutes: 0 }),
    ).toBeNull();
  });
});
