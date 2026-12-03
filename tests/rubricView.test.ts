import { describe, expect, it } from "vitest";
import { rubricRows, UNLINKED } from "../src/lib/rubricView";
import type { PlanData } from "../src/lib/schedule/types";

const plan = (overrides: Partial<PlanData> = {}): PlanData => ({
  version: 1,
  source: "ai",
  model: "test",
  deliverables: [],
  rubric: [],
  format_requirements: { word_count: null, citation_style: null, other: null },
  warnings: [],
  steps: [],
  settings: { bufferDays: 1 },
  ...overrides,
});

const step = (
  id: string,
  estHours: number,
  linked: string | null,
): PlanData["steps"][number] => ({
  id,
  order: 0,
  title: `Step ${id}`,
  est_hours: estHours,
  linked_criterion: linked,
  deliverable_id: null,
  uncertain: false,
  done: false,
  sessions: [],
  unscheduled_hours: 0,
});

const rubricItem = (
  criterion: string,
  weight: number | null,
): PlanData["rubric"][number] => ({
  criterion,
  weight_percent: weight,
  source_quote: "",
});

describe("rubricRows", () => {
  it("returns no rows for an empty plan", () => {
    expect(rubricRows(plan())).toEqual([]);
  });

  it("lists rubric criteria in rubric order with zero hours when unlinked", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 40), rubricItem("References", 20)],
      }),
    );
    expect(rows.map((r) => r.criterion)).toEqual(["Argument", "References"]);
    expect(rows.map((r) => r.plannedHours)).toEqual([0, 0]);
    expect(rows.map((r) => r.shareOfHours)).toEqual([0, 0]);
  });

  it("sums est_hours of steps matching the criterion exactly (after trim)", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 40)],
        steps: [
          step("a", 2, "Argument"),
          step("b", 3, "  Argument  "),
          step("c", 1, "argument"),
        ],
      }),
    );
    expect(rows[0].plannedHours).toBe(5);
  });

  it("puts steps with no criterion or an unknown one into Unlinked", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 40)],
        steps: [
          step("a", 2, "Argument"),
          step("b", 3, null),
          step("c", 1, "Not in rubric"),
        ],
      }),
    );
    expect(rows).toHaveLength(2);
    const unlinked = rows[1];
    expect(unlinked.criterion).toBe(UNLINKED);
    expect(unlinked.weightPercent).toBeNull();
    expect(unlinked.plannedHours).toBe(4);
    expect(unlinked.flagged).toBe(false);
  });

  it("computes shareOfHours against all planned step hours", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 40), rubricItem("Style", 30)],
        steps: [step("a", 4, "Argument"), step("b", 4, "Style"), step("c", 2, "Style")],
      }),
    );
    expect(rows[0].shareOfHours).toBeCloseTo(40, 5);
    expect(rows[1].shareOfHours).toBeCloseTo(60, 5);
  });

  it("handles whitespace-only rubric criteria", () => {
    const rows = rubricRows(
      plan({ rubric: [rubricItem("   ", 50)], steps: [step("a", 2, null)] }),
    );
    // The blank criterion is skipped; the step is unlinked.
    expect(rows).toHaveLength(1);
    expect(rows[0].criterion).toBe(UNLINKED);
    expect(rows[0].plannedHours).toBe(2);
  });

  it("omits the Unlinked row when every step is linked", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 40)],
        steps: [step("a", 2, "Argument")],
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].criterion).toBe("Argument");
  });

  it("returns zero shares when no hours are planned at all", () => {
    const rows = rubricRows(
      plan({ rubric: [rubricItem("Argument", 40)] }),
    );
    expect(rows[0].shareOfHours).toBe(0);
    expect(rows[0].plannedHours).toBe(0);
  });

  it("treats a null weight as never flagged", () => {
    const rows = rubricRows(
      plan({ rubric: [rubricItem("Argument", null)], steps: [step("a", 1, "Argument")] }),
    );
    expect(rows[0].flagged).toBe(false);
  });

  it("flags a heavy criterion with a small share of hours", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 50), rubricItem("Style", 5)],
        steps: [step("a", 10, "Style"), step("b", 0.5, "Argument")],
      }),
    );
    // Total 10.5 h: Argument 4.8% of hours but 50% of marks -> flagged.
    expect(rows[0].flagged).toBe(true);
    // Style: 5% weight, light -> never flagged.
    expect(rows[1].flagged).toBe(false);
  });

  it("does not flag a heavy criterion with a healthy share", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 50)],
        steps: [step("a", 10, "Argument"), step("b", 10, null)],
      }),
    );
    expect(rows[0].flagged).toBe(false);
  });

  it("flags zero linked hours on a heavy criterion", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 20), rubricItem("Style", 80)],
        steps: [step("a", 10, "Style")],
      }),
    );
    expect(rows[0].plannedHours).toBe(0);
    expect(rows[0].flagged).toBe(true);
  });

  it("flags at exactly 20% weight with exactly 10% share boundary correctly", () => {
    const rows = rubricRows(
      plan({
        rubric: [rubricItem("Argument", 20), rubricItem("Style", 20)],
        steps: [step("a", 1, "Argument"), step("b", 9, "Style")],
      }),
    );
    // Argument: 10% of hours at 20% weight -> exactly at the boundary, not flagged.
    expect(rows[0].flagged).toBe(false);
    // Style: 90% share, 20% weight -> not flagged.
    expect(rows[1].flagged).toBe(false);
  });
});
