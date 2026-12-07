import { describe, expect, it } from "vitest";
import { computeFlipTransform } from "@/lib/flipOrigin";

describe("computeFlipTransform", () => {
  it("falls back to a gentle scale-in when no origin rect is supplied", () => {
    expect(
      computeFlipTransform(null, { left: 100, top: 100, width: 360, height: 280 }),
    ).toEqual({ dx: 0, dy: 12, scale: 0.94 });
  });

  it("computes the center-to-center delta from origin block to centered modal", () => {
    const result = computeFlipTransform(
      { left: 60, top: 200, width: 80, height: 60 },
      { left: 400, top: 250, width: 400, height: 300 },
    );
    // origin center: (100, 230), target center: (600, 400) -> (-500, -170)
    expect(result.dx).toBe(-500);
    expect(result.dy).toBe(-170);
    // raw scale = max(80/400, 60/300) = 0.2 -> clamped to 0.28
    expect(result.scale).toBe(0.28);
  });

  it("clamps scale cleanly between 0.28 and 0.92 for large tiles", () => {
    const large = computeFlipTransform(
      { left: 100, top: 100, width: 500, height: 400 },
      { left: 100, top: 100, width: 400, height: 300 },
    );
    expect(large.scale).toBe(0.92);
    expect(large.dx).toBe(50);
    expect(large.dy).toBe(50);
  });
});
