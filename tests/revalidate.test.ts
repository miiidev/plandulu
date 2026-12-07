import { describe, expect, it } from "vitest";
import { shouldRevalidate } from "@/lib/revalidate";

describe("shouldRevalidate", () => {
  it("refetches when nothing has been fetched yet", () => {
    expect(shouldRevalidate(null, 1_700_000_000_000)).toBe(true);
  });

  it("stays quiet while the data is fresh (under 30s)", () => {
    const last = 1_700_000_000_000;
    expect(shouldRevalidate(last, last + 0)).toBe(false);
    expect(shouldRevalidate(last, last + 29_999)).toBe(false);
  });

  it("refetches once the last fetch is 30s old or older", () => {
    const last = 1_700_000_000_000;
    expect(shouldRevalidate(last, last + 30_001)).toBe(true);
    expect(shouldRevalidate(last, last + 30 * 60_000)).toBe(true);
  });

  it("treats the exact 30s boundary as stale", () => {
    const last = 1_700_000_000_000;
    expect(shouldRevalidate(last, last + 30_000)).toBe(true);
    expect(shouldRevalidate(last, last + 30_000 - 1)).toBe(false);
  });
});
