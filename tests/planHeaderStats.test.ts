import { describe, expect, it } from "vitest";
import { planHeaderStats } from "@/lib/planView";
import type { PlanData } from "@/lib/schedule/types";
import { deliverable, step, session } from "./helpers";

function planOf(steps: ReturnType<typeof step>[], deliverables?: ReturnType<typeof deliverable>[]): PlanData {
  return {
    title: "",
    settings: { bufferDays: 1 },
    deliverables: deliverables ?? [],
    rubric: [],
    steps,
  } as unknown as PlanData;
}

describe("planHeaderStats (desktop sidebar cards)", () => {
  it("returns the earliest due date across deliverables", () => {
    const data = planOf([], [
      deliverable("d2", "2026-12-21"),
      deliverable("d1", "2026-12-18"),
    ]);
    expect(planHeaderStats(data).dueDate).toBe("2026-12-18");
  });

  it("returns null when no deliverable has a date", () => {
    const data = planOf([], [deliverable("d1", null)]);
    expect(planHeaderStats(data).dueDate).toBe(null);
  });

  it("computes the done-hours percentage from session hours", () => {
    const data = planOf([
      step("s1", 1, 2, "d1", {
        sessions: [
          session("s1-1", "2026-12-02", "09:00", "10:00", true),
          session("s1-2", "2026-12-03", "09:00", "11:00", false),
        ],
      }),
    ]);
    // est_hours = 2; the done session covers 1h -> 50%
    expect(planHeaderStats(data).percent).toBe(50);
  });

  it("counts a finished step as fully done and clamps to 100", () => {
    const data = planOf([
      step("s1", 1, 2, "d1", { done: true }),
    ]);
    expect(planHeaderStats(data).percent).toBe(100);
  });

  it("returns 0 percent for an empty plan", () => {
    expect(planHeaderStats(planOf([])).percent).toBe(0);
  });
});
