import { describe, expect, it } from "vitest";
import { aiPlanSchema } from "@/lib/ai/schema";

const validPlan = {
  title: "Business Report",
  deliverables: [
    {
      name: "Report",
      due_date: "2026-12-18",
      due_time: "23:59",
      due_date_assumed: false,
      weight_percent: 100,
    },
  ],
  format_requirements: {
    word_count: "3000",
    citation_style: "APA 7th",
    other: null,
  },
  rubric: [
    { criterion: "Analysis", weight_percent: 40, source_quote: "Analysis of the chosen company 40%" },
  ],
  steps: [
    { order: 1, title: "Choose sources", est_hours: 2, linked_criterion: "Analysis", deliverable: "Report", uncertain: false },
    { order: 2, title: "Draft body", est_hours: 4, linked_criterion: null, deliverable: "Report", uncertain: true },
  ],
  warnings: [],
};

describe("aiPlanSchema", () => {
  it("accepts a valid plan", () => {
    const result = aiPlanSchema.safeParse(validPlan);
    expect(result.success).toBe(true);
  });

  it("rejects missing required keys", () => {
    expect(aiPlanSchema.safeParse({ ...validPlan, title: undefined }).success).toBe(false);
    const noHours = { ...validPlan, steps: [{ ...validPlan.steps[0], est_hours: undefined }] };
    expect(aiPlanSchema.safeParse(noHours).success).toBe(false);
    const noStepTitle = { ...validPlan, steps: [{ ...validPlan.steps[0], title: undefined }] };
    expect(aiPlanSchema.safeParse(noStepTitle).success).toBe(false);
  });

  it("rejects a bad date format", () => {
    const bad = {
      ...validPlan,
      deliverables: [{ ...validPlan.deliverables[0], due_date: "18-12-2026" }],
    };
    expect(aiPlanSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a bad time format", () => {
    const bad = {
      ...validPlan,
      deliverables: [{ ...validPlan.deliverables[0], due_time: "11 pm" }],
    };
    expect(aiPlanSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects non-positive est_hours", () => {
    for (const bad of [0, -2]) {
      const plan = {
        ...validPlan,
        steps: [{ ...validPlan.steps[0], est_hours: bad }],
      };
      expect(aiPlanSchema.safeParse(plan).success).toBe(false);
    }
  });

  it("coerces numeric strings for order, est_hours and weight_percent", () => {
    const plan = {
      ...validPlan,
      steps: [{ ...validPlan.steps[0], order: "3", est_hours: "2.5" }],
      deliverables: [{ ...validPlan.deliverables[0], weight_percent: "60" }],
      rubric: [{ ...validPlan.rubric[0], weight_percent: "40" }],
    };
    const result = aiPlanSchema.safeParse(plan);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.steps[0].order).toBe(3);
      expect(result.data.steps[0].est_hours).toBe(2.5);
      expect(result.data.deliverables[0].weight_percent).toBe(60);
      expect(result.data.rubric[0].weight_percent).toBe(40);
    }
  });

  it("converts a numeric word_count to a string", () => {
    const plan = {
      ...validPlan,
      format_requirements: { ...validPlan.format_requirements, word_count: 3000 },
    };
    const result = aiPlanSchema.safeParse(plan);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.format_requirements.word_count).toBe("3000");
    }
  });

  it("treats missing nullable fields as null and empty arrays as defaults", () => {
    const minimal = {
      title: "T",
      steps: [{ order: 1, title: "S", est_hours: 1 }],
    };
    const result = aiPlanSchema.safeParse(minimal);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.deliverables).toEqual([]);
      expect(result.data.rubric).toEqual([]);
      expect(result.data.warnings).toEqual([]);
      expect(result.data.steps[0].deliverable).toBe(null);
      expect(result.data.steps[0].uncertain).toBe(false);
      expect(result.data.format_requirements.word_count).toBe(null);
    }
  });
});
