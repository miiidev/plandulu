// Client-side conversion of the validated AI JSON into PlanData
// (handover section 6): generate ids, map each step's deliverable name to
// a deliverable_id, and set date_confirmed (false for assumed or missing
// dates, true for exact dates). Also builds the empty manual plan.

import type { PlanData, ScheduleStep } from "@/lib/schedule/types";
import type { PlanFromAi } from "./plan";

export interface ToPlanDataOptions {
  /** Injectable id generator (tests use a deterministic one). */
  newId?: () => string;
  /**
   * Default finish-early buffer (user preference, 0–3) applied to NEW
   * plans. Defaults to 1 (the previous behaviour) so all callers and
   * tests without the option are unchanged.
   */
  defaultBufferDays?: number;
}

function clampBuffer(days: number | undefined): number {
  if (days === undefined) return 1;
  return Math.min(3, Math.max(0, Math.round(days)));
}

/** Convert the AI output into the app's PlanData document. */
export function aiPlanToPlanData(
  ai: PlanFromAi,
  model: string | null,
  options: ToPlanDataOptions = {},
): PlanData {
  const newId = options.newId ?? (() => crypto.randomUUID());
  const bufferDays = clampBuffer(options.defaultBufferDays);

  const deliverables = ai.deliverables.map((d) => ({
    id: newId(),
    name: d.name,
    due_date: d.due_date,
    due_time: d.due_time,
    due_date_assumed: d.due_date_assumed,
    // Confirmed only when the date is present and was stated exactly.
    date_confirmed: d.due_date !== null && !d.due_date_assumed,
    weight_percent: d.weight_percent,
  }));

  // Map the AI's deliverable NAME to the generated id (first match wins).
  const idByName = new Map<string, string>();
  for (const d of deliverables) {
    if (!idByName.has(d.name)) idByName.set(d.name, d.id);
  }

  const steps: ScheduleStep[] = ai.steps.map((s) => ({
    id: newId(),
    order: s.order,
    title: s.title,
    est_hours: s.est_hours,
    linked_criterion: s.linked_criterion,
    deliverable_id: s.deliverable ? (idByName.get(s.deliverable) ?? null) : null,
    uncertain: s.uncertain,
    done: false,
    sessions: [],
    unscheduled_hours: 0,
  }));

  return {
    version: 1,
    source: "ai",
    model,
    deliverables,
    rubric: ai.rubric,
    format_requirements: ai.format_requirements,
    warnings: ai.warnings,
    steps,
    settings: { bufferDays },
  };
}

/** The plan title (the plans table needs 1-200 chars). */
export function planTitle(ai: { title: string }): string {
  return ai.title.trim().slice(0, 200) || "Untitled assignment";
}

/** A blank plan for manual mode ("Fill it in myself"). */
export function emptyManualPlanData(
  options: ToPlanDataOptions = {},
): PlanData {
  return {
    version: 1,
    source: "manual",
    model: null,
    deliverables: [],
    rubric: [],
    format_requirements: { word_count: null, citation_style: null, other: null },
    warnings: [],
    steps: [],
    settings: { bufferDays: clampBuffer(options.defaultBufferDays) },
  };
}

/** Convenience types used by the Start/Review screens. */
export interface PendingPlan {
  title: string;
  data: PlanData;
}

/** sessionStorage key for the plan being carried from Start to Review. */
export const PENDING_PLAN_KEY = "pending-plan";
