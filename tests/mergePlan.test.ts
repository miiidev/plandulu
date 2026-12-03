import { describe, expect, it } from "vitest";
import { mergePlanData, mergeSummary } from "../src/lib/ai/merge";
import { emptyManualPlanData, aiPlanToPlanData } from "../src/lib/ai/toPlanData";
import type { PlanData } from "../src/lib/schedule/types";

const deliverable = (
  id: string,
  name: string,
): PlanData["deliverables"][number] => ({
  id,
  name,
  due_date: "2026-12-18",
  due_time: null,
  due_date_assumed: false,
  date_confirmed: true,
  weight_percent: null,
});

const step = (
  id: string,
  order: number,
  deliverableId: string | null,
): PlanData["steps"][number] => ({
  id,
  order,
  title: `Step ${id}`,
  est_hours: 2,
  linked_criterion: null,
  deliverable_id: deliverableId,
  uncertain: false,
  done: false,
  sessions: [],
  unscheduled_hours: 0,
});

const basePlan = (): PlanData => ({
  version: 1,
  source: "ai",
  model: "model-a",
  deliverables: [deliverable("d1", "Essay")],
  rubric: [{ criterion: "Argument", weight_percent: 40, source_quote: "q" }],
  format_requirements: {
    word_count: "2000",
    citation_style: null,
    other: "Submit as PDF",
  },
  warnings: ["The due date was assumed."],
  steps: [step("s1", 1, "d1"), step("s2", 2, "d1")],
  settings: { bufferDays: 2 },
});

describe("mergePlanData", () => {
  it("concatenates deliverables, rubric and warnings", () => {
    const incoming: PlanData = {
      ...basePlan(),
      model: "model-b",
      deliverables: [deliverable("d2", "Slides")],
      rubric: [{ criterion: "Clarity", weight_percent: 20, source_quote: "q2" }],
      warnings: ["Second warning."],
    };
    const merged = mergePlanData(basePlan(), incoming);
    expect(merged.deliverables.map((d) => d.id)).toEqual(["d1", "d2"]);
    expect(merged.rubric.map((r) => r.criterion)).toEqual(["Argument", "Clarity"]);
    expect(merged.warnings).toEqual([
      "The due date was assumed.",
      "Second warning.",
    ]);
  });

  it("appends steps and renumbers order sequentially", () => {
    const incoming: PlanData = {
      ...basePlan(),
      steps: [step("s9", 1, "d2"), step("s10", 2, "d2")],
    };
    const merged = mergePlanData(basePlan(), incoming);
    expect(merged.steps.map((s) => s.id)).toEqual(["s1", "s2", "s9", "s10"]);
    expect(merged.steps.map((s) => s.order)).toEqual([1, 2, 3, 4]);
  });

  it("keeps the incoming steps' deliverable references (no auto-dedupe)", () => {
    const incoming: PlanData = {
      ...basePlan(),
      deliverables: [deliverable("d1", "Essay")], // same NAME, new id
      steps: [step("s9", 1, "d1")],
    };
    const merged = mergePlanData(basePlan(), incoming);
    // Both "Essay" deliverables survive; the new step points at the new one.
    expect(merged.deliverables.map((d) => d.name)).toEqual(["Essay", "Essay"]);
    const appended = merged.steps.find((s) => s.id === "s9");
    expect(appended?.deliverable_id).toBe("d1");
    // The original step still points at the original deliverable.
    const original = merged.steps.find((s) => s.id === "s1");
    expect(original?.deliverable_id).toBe("d1");
  });

  it("sets source to 'ai' and keeps settings", () => {
    const manual = emptyManualPlanData();
    const incoming = basePlan();
    const merged = mergePlanData(manual, incoming);
    expect(merged.source).toBe("ai");
    expect(merged.settings).toEqual(manual.settings);
  });

  it("keeps the current model, falling back to the incoming one", () => {
    expect(mergePlanData(basePlan(), { ...basePlan(), model: "model-b" }).model).toBe(
      "model-a",
    );
    const manual = emptyManualPlanData();
    expect(mergePlanData(manual, { ...basePlan(), model: "model-b" }).model).toBe(
      "model-b",
    );
  });

  it("merges format requirements: first stated value wins, 'other' concatenates", () => {
    const incoming: PlanData = {
      ...basePlan(),
      format_requirements: {
        word_count: "3000",
        citation_style: "APA",
        other: "Double spaced",
      },
    };
    const merged = mergePlanData(basePlan(), incoming);
    expect(merged.format_requirements.word_count).toBe("2000");
    expect(merged.format_requirements.citation_style).toBe("APA");
    expect(merged.format_requirements.other).toBe("Submit as PDF — Double spaced");
  });

  it("fills null format fields from the incoming plan", () => {
    const current = basePlan();
    current.format_requirements = {
      word_count: null,
      citation_style: null,
      other: null,
    };
    const merged = mergePlanData(current, basePlan());
    expect(merged.format_requirements.word_count).toBe("2000");
    expect(merged.format_requirements.other).toBe("Submit as PDF");
  });

  it("works from a real AI read pipeline (aiPlanToPlanData ids stay fresh)", () => {
    const aiJson = {
      title: "Second assignment",
      deliverables: [
        {
          name: "Presentation",
          due_date: "2026-12-20",
          due_time: null,
          due_date_assumed: true,
          weight_percent: 30,
        },
      ],
      steps: [
        {
          order: 1,
          title: "Build slides",
          est_hours: 4,
          uncertain: false,
          deliverable: "Presentation",
          linked_criterion: null,
        },
      ],
      rubric: [],
      warnings: [],
      format_requirements: { word_count: null, citation_style: null, other: null },
    };
    const incoming = aiPlanToPlanData(aiJson, "test-model");
    const merged = mergePlanData(basePlan(), incoming);
    // No id collisions with the current plan's ids.
    const currentIds = new Set([...basePlan().deliverables, ...basePlan().steps].map((x) => x.id));
    for (const d of merged.deliverables) {
      if (!currentIds.has(d.id)) expect(merged.deliverables.filter((x) => x.id === d.id)).toHaveLength(1);
    }
    expect(merged.steps[merged.steps.length - 1].title).toBe("Build slides");
    // The new step points at the freshly created deliverable.
    const newDeliverable = merged.deliverables.find((d) => d.name === "Presentation");
    expect(newDeliverable).toBeDefined();
    expect(merged.steps[merged.steps.length - 1].deliverable_id).toBe(newDeliverable!.id);
  });
});

describe("mergeSummary", () => {
  it("counts what the merge added", () => {
    const before = basePlan();
    const after = mergePlanData(before, {
      ...basePlan(),
      deliverables: [deliverable("d2", "Slides"), deliverable("d3", "Poster")],
      steps: [step("s9", 1, "d2")],
    });
    expect(mergeSummary(before, after)).toEqual({ deliverables: 2, steps: 1 });
  });
});
