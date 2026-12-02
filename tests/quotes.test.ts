import { describe, expect, it } from "vitest";
import {
  normalizeForQuoteMatch,
  quoteAppearsInBrief,
  verifyQuotes,
} from "@/lib/ai/quotes";

const brief = `Individual Assignment (40%)
Due: Friday, 18 December 2026, 11:59 pm
- Analysis of the chosen company — 40%
- Report Format: 3000 words, APA 7th edition
Submit via the LMS portal.`;

describe("normalizeForQuoteMatch", () => {
  it("lowercases and collapses whitespace", () => {
    expect(normalizeForQuoteMatch("  ANALYSIS   of\n\nthe  Company ")).toBe(
      "analysis of the company",
    );
  });

  it("normalises dashes and bullets", () => {
    expect(normalizeForQuoteMatch("company — 40%")).toBe("company - 40%");
    expect(normalizeForQuoteMatch("• item")).toBe("item");
  });
});

describe("quoteAppearsInBrief", () => {
  it("matches an exact quote", () => {
    expect(quoteAppearsInBrief("3000 words, APA 7th edition", brief)).toBe(true);
  });

  it("matches despite case differences", () => {
    expect(quoteAppearsInBrief("ANALYSIS OF THE CHOSEN COMPANY", brief)).toBe(true);
  });

  it("matches despite whitespace differences", () => {
    expect(quoteAppearsInBrief("3000   words,\tAPA  7th edition", brief)).toBe(true);
  });

  it("matches despite dash differences", () => {
    expect(quoteAppearsInBrief("chosen company — 40%", brief)).toBe(true);
    expect(quoteAppearsInBrief("chosen company - 40%", brief)).toBe(true);
  });

  it("matches despite bullet differences", () => {
    expect(quoteAppearsInBrief("- Analysis of the chosen company — 40%", brief)).toBe(true);
    expect(quoteAppearsInBrief("• Analysis of the chosen company — 40%", brief)).toBe(true);
  });

  it("does not match a quote that is not in the brief", () => {
    expect(quoteAppearsInBrief("Group presentation of 10 minutes", brief)).toBe(false);
  });

  it("does not match an empty quote", () => {
    expect(quoteAppearsInBrief("   ", brief)).toBe(false);
  });
});

describe("verifyQuotes", () => {
  const rubric = [
    { criterion: "Analysis", weight_percent: 40, source_quote: "Analysis of the chosen company — 40%" },
    { criterion: "Not in brief", weight_percent: 10, source_quote: "Ten minute presentation" },
  ];

  it("keeps matching items unflagged and flags missing ones", () => {
    const result = verifyQuotes(rubric, brief);
    expect(result[0].quote_unverified).toBeUndefined();
    expect(result[1].quote_unverified).toBe(true);
    // Items are kept, not removed.
    expect(result[1].criterion).toBe("Not in brief");
    expect(result[1].source_quote).toBe("Ten minute presentation");
  });
});
