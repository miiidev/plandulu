// "What you're marked on" (phase 2 feature F3): derive, from the stored
// plan alone (no AI, no new data), how the student's planned hours line up
// with the rubric criteria weights — so effort misallocated against marks
// is visible before the deadline.
//
// Pure derivation from PlanData; unit tested in tests/rubricView.test.ts.

import type { PlanData } from "@/lib/schedule/types";

export interface RubricRow {
  /** Rubric criterion (trimmed); "Unlinked" for no/unknown criterion. */
  criterion: string;
  /** Weight % from the rubric; null when the rubric does not state one. */
  weightPercent: number | null;
  /** Sum of est_hours of steps linked to this criterion. */
  plannedHours: number;
  /** plannedHours as a percentage of ALL planned step hours (0–100). */
  shareOfHours: number;
  /**
   * Gentle flag: the criterion is worth >= 20% of the marks but receives
   * < 10% of the planned hours (which includes zero linked hours).
   */
  flagged: boolean;
}

/** The group name for steps with no criterion or a criterion not in the rubric. */
export const UNLINKED = "Unlinked";

/** Minimum share of planned hours before a heavy criterion is flagged. */
const MIN_SHARE_WHEN_HEAVY = 10;
/** Weight (percent) from which a criterion counts as "heavy". */
const HEAVY_WEIGHT = 20;

/**
 * One row per rubric criterion (in rubric order), then an "Unlinked" row
 * when any steps have no criterion or an unknown one.
 */
export function rubricRows(plan: PlanData): RubricRow[] {
  const totalHours = plan.steps.reduce((sum, s) => sum + s.est_hours, 0);

  const rows = new Map<
    string,
    { weightPercent: number | null; plannedHours: number }
  >();
  for (const r of plan.rubric) {
    const key = r.criterion.trim();
    if (key.length === 0 || rows.has(key)) continue;
    rows.set(key, { weightPercent: r.weight_percent, plannedHours: 0 });
  }

  let unlinkedHours = 0;
  for (const step of plan.steps) {
    const key = step.linked_criterion?.trim() ?? "";
    const row = key.length > 0 ? rows.get(key) : undefined;
    if (row) {
      row.plannedHours += step.est_hours;
    } else {
      unlinkedHours += step.est_hours;
    }
  }

  const share = (hours: number): number =>
    totalHours > 0 ? (hours / totalHours) * 100 : 0;

  const out: RubricRow[] = [];
  for (const [criterion, row] of rows) {
    const shareOfHours = share(row.plannedHours);
    out.push({
      criterion,
      weightPercent: row.weightPercent,
      plannedHours: row.plannedHours,
      shareOfHours,
      flagged:
        row.weightPercent !== null &&
        row.weightPercent >= HEAVY_WEIGHT &&
        shareOfHours < MIN_SHARE_WHEN_HEAVY,
    });
  }

  if (unlinkedHours > 0) {
    out.push({
      criterion: UNLINKED,
      weightPercent: null,
      plannedHours: unlinkedHours,
      shareOfHours: share(unlinkedHours),
      flagged: false,
    });
  }

  return out;
}
