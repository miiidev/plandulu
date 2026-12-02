import { describe, expect, it } from "vitest";
import { extractJson, parseModelOutput } from "@/lib/ai/parse";

describe("extractJson / parseModelOutput", () => {
  it("parses valid JSON", () => {
    expect(parseModelOutput('{"title":"Essay"}')).toEqual({ title: "Essay" });
  });

  it("parses fenced JSON", () => {
    expect(parseModelOutput('```json\n{"title":"Essay"}\n```')).toEqual({
      title: "Essay",
    });
    expect(parseModelOutput('```\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("parses JSON with extra text around it", () => {
    expect(
      parseModelOutput('Sure! Here is your plan:\n{"a":1}\nHope it helps.'),
    ).toEqual({ a: 1 });
  });

  it("returns null for an empty string", () => {
    expect(parseModelOutput("")).toBe(null);
    expect(extractJson("   ")).toBe(null);
  });

  it("returns null for truncated JSON", () => {
    expect(parseModelOutput('{"title":"Essay","steps":[')).toBe(null);
    expect(extractJson("{oops")).toBe(null);
  });

  it("returns null when there are no braces at all", () => {
    expect(parseModelOutput("Sorry, I cannot help with that.")).toBe(null);
  });

  it("keeps nested braces in the extracted slice", () => {
    expect(extractJson('noise {"a":{"b":2}} noise')).toBe('{"a":{"b":2}}');
  });
});
