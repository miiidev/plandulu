// Study rhythm presets (Phase 2.1): three whole-habit starting points for
// the Study hours settings. Pure module — no React, no I/O, unit tested.
//
// A preset is a BUNDLE of the existing TimetableData study-habit fields
// (studyWindow / maxHoursPerDay / preferredTime / breakMinutes). Applying
// one never touches classes, days off or busy blocks; detecting one only
// matches when every field lines up, so custom setups show no highlight.

import type { TimetableData } from "@/lib/schedule/types";

export type StudyPresetKey = "early" | "balanced" | "night";

export interface StudyPreset {
  key: StudyPresetKey;
  label: string;
  /** One-line scannable hint shown under the label. */
  hint: string;
  studyWindow: { start: string; end: string };
  maxHoursPerDay: number;
  preferredTime: "morning" | "afternoon" | "evening";
  breakMinutes: 15;
}

export const STUDY_PRESET_KEYS: readonly StudyPresetKey[] = [
  "early",
  "balanced",
  "night",
] as const;

export const STUDY_PRESETS: Record<StudyPresetKey, StudyPreset> = {
  early: {
    key: "early",
    label: "Early bird",
    hint: "Start at 8 am · done by 8 pm · 3 h/day",
    studyWindow: { start: "08:00", end: "20:00" },
    maxHoursPerDay: 3,
    preferredTime: "morning",
    breakMinutes: 15,
  },
  balanced: {
    key: "balanced",
    label: "Balanced",
    hint: "Start at 9 am · wrap up by 10 pm · 4 h/day",
    studyWindow: { start: "09:00", end: "22:00" },
    maxHoursPerDay: 4,
    preferredTime: "afternoon",
    breakMinutes: 15,
  },
  night: {
    key: "night",
    label: "Night owl",
    hint: "Start at 11 am · study till 11:45 pm · 4 h/day",
    studyWindow: { start: "11:00", end: "23:45" },
    maxHoursPerDay: 4,
    preferredTime: "evening",
    breakMinutes: 15,
  },
};

/** Which preset (if any) the current study-habit settings match exactly. */
export function detectStudyPreset(tt: TimetableData): StudyPresetKey | null {
  for (const key of STUDY_PRESET_KEYS) {
    const p = STUDY_PRESETS[key];
    if (
      tt.studyWindow.start === p.studyWindow.start &&
      tt.studyWindow.end === p.studyWindow.end &&
      tt.maxHoursPerDay === p.maxHoursPerDay &&
      (tt.preferredTime ?? null) === p.preferredTime &&
      tt.breakMinutes === p.breakMinutes
    ) {
      return key;
    }
  }
  return null;
}

/**
 * Apply a preset's study habits to a timetable. Classes, days off, busy
 * blocks and the skipped flag are preserved untouched.
 */
export function applyStudyPreset(
  tt: TimetableData,
  key: StudyPresetKey,
): TimetableData {
  const p = STUDY_PRESETS[key];
  return {
    ...tt,
    studyWindow: { start: p.studyWindow.start, end: p.studyWindow.end },
    maxHoursPerDay: p.maxHoursPerDay,
    preferredTime: p.preferredTime,
    breakMinutes: p.breakMinutes,
  };
}
