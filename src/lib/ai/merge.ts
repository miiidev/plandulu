// Second-brief merge (phase 2 feature F5, Review-level merge — owner
// approved): merge a NEW AI-read plan into the current draft on Review.
//
// Rules (HANDOVER-PHASE2.md section 6 F5):
// - Deliverables/steps/rubric/warnings are APPENDED — nothing is matched or
//   merged by name, and no duplicates are removed automatically. The user
//   dedupes manually on Review (delete buttons already exist there).
// - Steps are renumbered sequentially after the merge (order is a position).
// - The merged plan's source becomes "ai" (content came from AI reads).
// - Pure: no I/O, no id generation — the caller feeds in an incoming
//   PlanData whose ids are already fresh (aiPlanToPlanData generates them).

import type { PlanData } from "@/lib/schedule/types";

export function mergePlanData(
  current: PlanData,
  incoming: PlanData,
): PlanData {
  return {
    version: 1,
    source: "ai",
    // The read that produced the merged content; kept from the current plan
    // when it already had one.
    model: current.model ?? incoming.model,
    deliverables: [...current.deliverables, ...incoming.deliverables],
    rubric: [...current.rubric, ...incoming.rubric],
    format_requirements: {
      // First stated value wins; the free-text "other" lines concatenate.
      word_count: current.format_requirements.word_count ??
        incoming.format_requirements.word_count,
      citation_style: current.format_requirements.citation_style ??
        incoming.format_requirements.citation_style,
      other:
        [current.format_requirements.other, incoming.format_requirements.other]
          .filter((t) => t !== null && t.trim() !== "")
          .join(" — ") || null,
    },
    warnings: [...current.warnings, ...incoming.warnings],
    // Append the new steps; order is a position, so renumber 1..n.
    steps: [...current.steps, ...incoming.steps].map((s, i) => ({
      ...s,
      order: i + 1,
    })),
    settings: current.settings,
  };
}

/** How much the merge added (for the "check for duplicates" note). */
export function mergeSummary(
  before: PlanData,
  after: PlanData,
): { deliverables: number; steps: number } {
  return {
    deliverables: after.deliverables.length - before.deliverables.length,
    steps: after.steps.length - before.steps.length,
  };
}
