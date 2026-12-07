import { describe, expect, it } from "vitest";
import {
  SAMPLE_BRIEF_DAYS_AHEAD,
  sampleBriefText,
  sampleDueDate,
} from "@/lib/sampleBrief";

describe("sampleBrief", () => {
  it("computes a due date 11 days ahead of today", () => {
    expect(sampleDueDate("2026-12-07")).toBe("2026-12-18");
    expect(sampleDueDate("2026-12-20")).toBe("2026-12-31");
    // Rolls into the next month/year cleanly.
    expect(sampleDueDate("2026-12-25")).toBe("2027-01-05");
    expect(SAMPLE_BRIEF_DAYS_AHEAD).toBe(11);
  });

  it("embeds the computed due date as a full weekday string", () => {
    const text = sampleBriefText("2026-12-07");
    expect(text).toContain("Friday, 18 December 2026");
    // A different today produces a different (never stale) date.
    const other = sampleBriefText("2026-12-20");
    expect(other).toContain("Thursday, 31 December 2026");
  });

  it("is clearly marked as a sample and stays within the brief limits", () => {
    const text = sampleBriefText("2026-12-07");
    expect(text).toContain("SAMPLE BRIEF");
    // The Start screen's MIN_BRIEF is 200; MAX is 12,000.
    expect(text.length).toBeGreaterThan(200);
    expect(text.length).toBeLessThan(12000);
    // The target band from the spec (~700-900 characters).
    expect(text.length).toBeGreaterThanOrEqual(700);
    expect(text.length).toBeLessThanOrEqual(900);
  });

  it("contains realistic structure the AI can extract", () => {
    const text = sampleBriefText("2026-12-07");
    expect(text).toContain("Deliverables and weights");
    expect(text).toContain("Marking rubric");
    expect(text).toContain("Estimated workload");
    expect(text).toContain("11:59 pm");
  });
});
