// Local user preferences (Phase 2.3): safe localStorage-backed settings.
// Pure module + thin guarded storage helpers — no React, unit tested.
//
// - SSR-safe: every access checks for `window` first.
// - Zod-validated with defaults: corrupted or partial stored data falls
//   back to the defaults, never throws.
// - These are DEVICE-local conveniences (densities, default timers,
//   animations) — deliberately not synced to the database.

import { z } from "zod";

export const USER_PREFS_KEY = "plandulu-prefs-v1";

export const userPrefsSchema = z.object({
  defaultBufferDays: z
    .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])
    .default(1),
  defaultFocusPreset: z.enum(["50/10", "25/5"]).default("50/10"),
  weekMobileSpan: z.enum(["week", "3day"]).default("week"),
  weekDimClasses: z.boolean().default(false),
  weekDensity: z.enum(["compact", "spacious"]).default("compact"),
  /** Fun motion (fills, pops, slides) — device-local toggle. */
  animations: z.boolean().default(true),
});

export type UserPrefs = z.infer<typeof userPrefsSchema>;

/** The canonical defaults (also what any missing field falls back to). */
export const DEFAULT_USER_PREFS: UserPrefs = userPrefsSchema.parse({});

/** Read + validate the stored prefs; any failure degrades to defaults. */
export function loadUserPrefs(): UserPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_USER_PREFS };
  try {
    const raw = window.localStorage.getItem(USER_PREFS_KEY);
    if (!raw) return { ...DEFAULT_USER_PREFS };
    const parsed = userPrefsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { ...DEFAULT_USER_PREFS };
  } catch {
    return { ...DEFAULT_USER_PREFS };
  }
}

/** Validate + persist (silently no-ops without storage). */
export function saveUserPrefs(prefs: UserPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      USER_PREFS_KEY,
      JSON.stringify(userPrefsSchema.parse(prefs)),
    );
  } catch {
    // Private mode / storage disabled: in-memory preferences keep working.
  }
}

/** Merge a patch into the stored prefs and persist; returns the result. */
export function updateUserPrefs(patch: Partial<UserPrefs>): UserPrefs {
  const next = { ...loadUserPrefs(), ...patch };
  saveUserPrefs(next);
  return next;
}

/**
 * Apply the Animations toggle to <html data-animations>. When off, the
 * CSS in globals.css suppresses the big motion (pops, slides, disclosure
 * glide, pulses); instant color/check feedback is kept. No-ops on server.
 */
export function applyAnimations(on: boolean): void {
  if (typeof document === "undefined") return;
  if (on) {
    delete document.documentElement.dataset.animations;
  } else {
    document.documentElement.dataset.animations = "off";
  }
}
