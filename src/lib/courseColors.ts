// Curated academic course color palette for multi-assignment differentiation.
// Pure module (no React, no I/O, unit tested).
//
// Pandan design rules:
// - `bar` is the vibrant left-bar/dot hex — Pandan #0E6B53 leads as the
//   default course, then Duolingo-bright support hues (Sky #1CB0F6, Berry
//   #9B5DE5, Lagoon #16A3B5, Leaf #58CC02, Graphite #6B7B86).
// - `accent` is the calibrated deeper ink shade — used for course-code
//   TEXT labels (WCAG AA on the light card surfaces).
// - `surface` / `border` are the tint + hairline.
// - Next Up (solid Pandan primary) keeps top visual priority; fixed classes
//   and study sessions share the curated 10-hue palette.
// - Excludes Amber (#B45309) and Red (#C62828) so earned urgency and
//   destructive warnings remain unambiguous.
// - The DB enum keys ("indigo"…"slate") are UNCHANGED so every stored
//   Supabase row and JSON backup stays 100% valid; only the hues moved.

import type { CourseColorKey, PlanData } from "@/lib/schedule/types";

export const COURSE_COLOR_KEYS: readonly CourseColorKey[] = [
  "indigo",
  "teal",
  "plum",
  "ocean",
  "forest",
  "slate",
  // Extended palette — appended last so existing auto-assigned colors keep
  // their keys.
  "rose",
  "cocoa",
  "olive",
  "violet",
] as const;

export interface CourseColorToken {
  key: CourseColorKey;
  label: string;
  /** Course-code text labels (AA in both themes). */
  accent: string;
  /** 3px left bars, swatch dots, modal strips — the vibrant course hex. */
  bar: string;
  /** Ultra-soft card background tint. */
  surface: string;
  /** Hairline card border. */
  border: string;
}

// Each value resolves through the CSS custom properties in globals.css
// with the light hex as fallback, so non-CSS consumers still see a
// concrete color.
export const COURSE_COLORS: Record<CourseColorKey, CourseColorToken> = {
  indigo: {
    key: "indigo",
    label: "Pandan",
    accent: "var(--course-indigo-accent, #0A4A3A)",
    bar: "var(--course-indigo-bar, #0E6B53)",
    surface: "var(--course-indigo-surface, #E2F1EA)",
    border: "var(--course-indigo-border, #A9D4C1)",
  },
  teal: {
    key: "teal",
    label: "Lagoon",
    accent: "var(--course-teal-accent, #0C6B78)",
    bar: "var(--course-teal-bar, #16A3B5)",
    surface: "var(--course-teal-surface, #E6F7F9)",
    border: "var(--course-teal-border, #9EDCE4)",
  },
  plum: {
    key: "plum",
    label: "Berry",
    accent: "var(--course-plum-accent, #6C35A3)",
    bar: "var(--course-plum-bar, #9B5DE5)",
    surface: "var(--course-plum-surface, #F4ECFD)",
    border: "var(--course-plum-border, #D4B5F6)",
  },
  ocean: {
    key: "ocean",
    label: "Sky",
    accent: "var(--course-ocean-accent, #145EA8)",
    bar: "var(--course-ocean-bar, #1CB0F6)",
    surface: "var(--course-ocean-surface, #E6F6FE)",
    border: "var(--course-ocean-border, #9ADBFB)",
  },
  forest: {
    key: "forest",
    label: "Leaf",
    accent: "var(--course-forest-accent, #3D7A14)",
    bar: "var(--course-forest-bar, #58CC02)",
    surface: "var(--course-forest-surface, #EEFAE4)",
    border: "var(--course-forest-border, #B7E894)",
  },
  slate: {
    key: "slate",
    label: "Graphite",
    accent: "var(--course-slate-accent, #3E4A52)",
    bar: "var(--course-slate-bar, #6B7B86)",
    surface: "var(--course-slate-surface, #EDF1F4)",
    border: "var(--course-slate-border, #C5CFD6)",
  },
  rose: {
    key: "rose",
    label: "Rose",
    accent: "var(--course-rose-accent, #A81A5C)",
    bar: "var(--course-rose-bar, #E5488F)",
    surface: "var(--course-rose-surface, #FDECF4)",
    border: "var(--course-rose-border, #F7B9D2)",
  },
  cocoa: {
    key: "cocoa",
    label: "Cocoa",
    accent: "var(--course-cocoa-accent, #6E4227)",
    bar: "var(--course-cocoa-bar, #A9714B)",
    surface: "var(--course-cocoa-surface, #F7EFE8)",
    border: "var(--course-cocoa-border, #DCC0AA)",
  },
  olive: {
    key: "olive",
    label: "Olive",
    accent: "var(--course-olive-accent, #5D6B14)",
    bar: "var(--course-olive-bar, #8CA22B)",
    surface: "var(--course-olive-surface, #F3F6E3)",
    border: "var(--course-olive-border, #CDD79B)",
  },
  violet: {
    key: "violet",
    label: "Violet",
    accent: "var(--course-violet-accent, #4A32B8)",
    bar: "var(--course-violet-bar, #7B61FF)",
    surface: "var(--course-violet-surface, #EEEBFE)",
    border: "var(--course-violet-border, #C7BCFB)",
  },
};

export function getCourseColor(
  key: CourseColorKey | undefined,
): CourseColorToken {
  return key && key in COURSE_COLORS
    ? COURSE_COLORS[key]
    : COURSE_COLORS.indigo;
}

/**
 * Deterministically assigns a course color to every plan:
 * - Plans with an explicit `data.color` keep their chosen color.
 * - Remaining plans receive the next unused palette color (cycling cleanly
 *   only after all palette colors are taken), so briefs never collide
 *   visually.
 */
export function assignPlanColors(
  plans: Array<{ id: string; data: Pick<PlanData, "color"> }>,
): Map<string, CourseColorKey> {
  const result = new Map<string, CourseColorKey>();
  const used = new Set<CourseColorKey>();

  for (const p of plans) {
    if (p.data.color && p.data.color in COURSE_COLORS) {
      result.set(p.id, p.data.color);
      used.add(p.data.color);
    }
  }

  let fallbackIndex = 0;
  for (const p of plans) {
    if (result.has(p.id)) continue;
    const nextUnused = COURSE_COLOR_KEYS.find((k) => !used.has(k));
    const chosen =
      nextUnused ?? COURSE_COLOR_KEYS[fallbackIndex % COURSE_COLOR_KEYS.length];
    fallbackIndex += 1;
    result.set(p.id, chosen);
    used.add(chosen);
  }

  return result;
}

/**
 * Deterministically picks the color key for a timetable subject name:
 * - If ANY class with the same name carries a valid explicit `color`,
 *   that color applies to every slot of that subject.
 * - Otherwise unique subject names are sorted alphabetically and mapped
 *   across `COURSE_COLOR_KEYS` (cycling cleanly after the palette is used).
 * - Returns `undefined` when `name` is not present in `classes`.
 */
export function classColorKeyFor(
  name: string,
  classes: ReadonlyArray<{ name: string; color?: CourseColorKey }>,
): CourseColorKey | undefined {
  let found = false;
  for (const c of classes) {
    if (c.name !== name) continue;
    found = true;
    if (c.color && c.color in COURSE_COLORS) {
      return c.color;
    }
  }
  if (!found) return undefined;

  const uniqueNames = Array.from(new Set(classes.map((c) => c.name))).sort(
    (a, b) => a.localeCompare(b),
  );
  const idx = uniqueNames.indexOf(name);
  if (idx < 0) return undefined;
  return COURSE_COLOR_KEYS[idx % COURSE_COLOR_KEYS.length];
}
