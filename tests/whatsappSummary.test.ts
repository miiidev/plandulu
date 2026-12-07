import { describe, expect, it } from "vitest";
import { ownershipHours, whatsappSummary } from "@/lib/whatsappSummary";
import type { ScheduleStep } from "@/lib/schedule/types";

const step = (id: string, title: string, hours: number, owner?: string): ScheduleStep => ({
  id,
  order: 1,
  title,
  est_hours: hours,
  linked_criterion: null,
  deliverable_id: null,
  uncertain: false,
  done: false,
  unscheduled_hours: 0,
  sessions: [],
  ...(owner !== undefined ? { owner } : {}),
});

describe("ownershipHours", () => {
  it("splits planned hours between the student and teammates", () => {
    const hours = ownershipHours([
      step("a", "Research", 2), // no owner = Me
      step("b", "Slides", 2.5, "Alex"),
      step("c", "Writing", 1.5), // Me
      step("d", "Design", 1, "Sam"),
    ]);
    expect(hours.mineHours).toBe(3.5);
    expect(hours.teamHours).toBe(3.5);
  });
});

describe("whatsappSummary", () => {
  const steps = [
    step("a", "Draft outline", 1.5), // Me
    step("b", "Slides", 2, "Alex"),
    step("c", "Research", 2), // Me
    step("d", "Format check", 0.5, "Sam"),
  ];

  it("formats the bold title, due date and owner groups", () => {
    const text = whatsappSummary({
      title: "BEN 3223 Report",
      dueDate: "2026-12-18",
      steps,
    });
    const lines = text.split("\n");
    expect(lines[0]).toBe("*BEN 3223 Report*");
    expect(lines[1]).toBe("Due: Fri 18 Dec");
    expect(text).toContain("*Me* · 3.5h");
    expect(text).toContain("- Draft outline (1.5h)");
    expect(text).toContain("*Alex* · 2h");
    expect(text).toContain("- Slides (2h)");
    expect(text).toContain("*Sam* · 0.5h");
  });

  it("falls back to a deliverable due date when none is given", () => {
    const text = whatsappSummary({
      title: "BEN 3223 Report",
      dueDate: null,
      steps: [],
      deliverables: [{ id: "d", name: "Report", due_date: "2026-12-18", due_time: null, date_confirmed: true }],
    });
    expect(text).toContain("Due: Fri 18 Dec");
  });

  it("treats a missing owner as Me", () => {
    const text = whatsappSummary({
      title: "P",
      dueDate: null,
      steps: [step("a", "Only task", 1)],
    });
    expect(text).toContain("*Me* · 1h");
    expect(text).not.toContain("*undefined*");
  });
});
