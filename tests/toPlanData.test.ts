import { describe, expect, it } from "vitest";
import {
  aiPlanToPlanData,
  emptyManualPlanData,
  planTitle,
} from "@/lib/ai/toPlanData";
import type { PlanFromAi } from "@/lib/ai/plan";

const ai: PlanFromAi = {
  title: "Business Report",
  deliverables: [
    { name: "Report", due_date: "2026-12-18", due_time: "23:59", due_date_assumed: false, weight_percent: 80 },
    { name: "Slides", due_date: "2026-12-15", due_time: null, due_date_assumed: true, weight_percent: 20 },
    { name: "Draft", due_date: null, due_time: null, due_date_assumed: true, weight_percent: null },
  ],
  format_requirements: { word_count: "3000", citation_style: "APA 7th", other: null },
  rubric: [
    { criterion: "Analysis", weight_percent: 40, source_quote: "Analysis 40%" },
    { criterion: "Ghost", weight_percent: 10, source_quote: "not in brief", quote_unverified: true },
  ],
  warnings: ["Due date for Slides was assumed."],
  steps: [
    { order: 1, title: "Collect sources", est_hours: 2, linked_criterion: "Analysis", deliverable: "Report", uncertain: false },
    { order: 2, title: "Make slides", est_hours: 3, linked_criterion: null, deliverable: "Slides", uncertain: true },
    { order: 3, title: "Generic step", est_hours: 1, linked_criterion: null, deliverable: null, uncertain: false },
    { order: 4, title: "Unknown target", est_hours: 1, linked_criterion: null, deliverable: "Not a real deliverable", uncertain: false },
  ],
};

function deterministicIds() {
  let n = 0;
  return () => `id-${++n}`;
}

describe("aiPlanToPlanData", () => {
  const data = aiPlanToPlanData(ai, "test-model", { newId: deterministicIds() });

  it("generates ids for deliverables and steps", () => {
    expect(data.deliverables.map((d) => d.id)).toEqual(["id-1", "id-2", "id-3"]);
    expect(data.steps.map((s) => s.id)).toEqual(["id-4", "id-5", "id-6", "id-7"]);
  });

  it("maps each step's deliverable name to a deliverable_id", () => {
    expect(data.steps[0].deliverable_id).toBe("id-1"); // Report
    expect(data.steps[1].deliverable_id).toBe("id-2"); // Slides
    expect(data.steps[2].deliverable_id).toBe(null); // no deliverable
    expect(data.steps[3].deliverable_id).toBe(null); // unknown name
  });

  it("sets date_confirmed only for exact dates", () => {
    expect(data.deliverables[0].date_confirmed).toBe(true); // exact date
    expect(data.deliverables[1].date_confirmed).toBe(false); // assumed
    expect(data.deliverables[2].date_confirmed).toBe(false); // null date
  });

  it("carries over the AI fields", () => {
    expect(data.source).toBe("ai");
    expect(data.model).toBe("test-model");
    expect(data.settings.bufferDays).toBe(1);
    expect(data.format_requirements.word_count).toBe("3000");
    expect(data.warnings).toEqual(["Due date for Slides was assumed."]);
    expect(data.rubric[1].quote_unverified).toBe(true);
    expect(data.steps[1].uncertain).toBe(true);
    expect(data.steps.every((s) => s.done === false && s.sessions.length === 0)).toBe(true);
  });
});

describe("planTitle", () => {
  it("trims and truncates to 200 characters", () => {
    expect(planTitle({ title: "  Report  " })).toBe("Report");
    expect(planTitle({ title: "x".repeat(300) }).length).toBe(200);
  });

  it("falls back when empty", () => {
    expect(planTitle({ title: "   " })).toBe("Untitled assignment");
  });
});

describe("emptyManualPlanData", () => {
  it("is a blank manual plan", () => {
    const data = emptyManualPlanData();
    expect(data.source).toBe("manual");
    expect(data.model).toBe(null);
    expect(data.deliverables).toEqual([]);
    expect(data.steps).toEqual([]);
    expect(data.settings.bufferDays).toBe(1);
  });
});
