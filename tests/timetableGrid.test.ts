import { describe, expect, it } from "vitest";
import {
  classRows,
  dragRange,
  GRID_END_MIN,
  GRID_ROWS,
  GRID_START_MIN,
  hhmmToSlot,
  slotToHhmm,
} from "../src/lib/timetableGrid";

describe("slotToHhmm", () => {
  it("maps rows to 30-minute slot starts", () => {
    expect(slotToHhmm(0)).toBe("08:00");
    expect(slotToHhmm(1)).toBe("08:30");
    expect(slotToHhmm(2)).toBe("09:00");
    expect(slotToHhmm(GRID_ROWS - 1)).toBe("21:30");
  });

  it("clamps out-of-range rows", () => {
    expect(slotToHhmm(-5)).toBe("08:00");
    expect(slotToHhmm(999)).toBe("21:30");
    expect(slotToHhmm(2.4)).toBe("09:00"); // rounded
  });
});

describe("hhmmToSlot", () => {
  it("maps times onto the grid, snapping down", () => {
    expect(hhmmToSlot("08:00")).toBe(0);
    expect(hhmmToSlot("09:20")).toBe(2); // snaps into the 09:00 slot
    expect(hhmmToSlot("21:30")).toBe(GRID_ROWS - 1);
  });

  it("rejects times outside the grid or invalid", () => {
    expect(hhmmToSlot("07:30")).toBeNull();
    expect(hhmmToSlot("22:00")).toBeNull();
    expect(hhmmToSlot("25:00")).toBeNull();
    expect(hhmmToSlot("nope")).toBeNull();
  });
});

describe("classRows", () => {
  it("maps a class to its row span", () => {
    expect(classRows({ start: "10:00", end: "12:00" })).toEqual({ from: 4, to: 8 });
    expect(classRows({ start: "21:30", end: "22:00" })).toEqual({
      from: GRID_ROWS - 1,
      to: GRID_ROWS,
    });
  });

  it("returns null for out-of-range or inverted classes", () => {
    expect(classRows({ start: "07:00", end: "09:00" })).toBeNull();
    expect(classRows({ start: "12:00", end: "12:00" })).toBeNull();
  });
});

describe("dragRange", () => {
  it("normalises either drag direction", () => {
    expect(dragRange(4, 7)).toEqual({ start: 4, end: 7 });
    expect(dragRange(7, 4)).toEqual({ start: 4, end: 7 });
    expect(dragRange(3, 3)).toEqual({ start: 3, end: 3 }); // one slot
  });

  it("clamps to the grid and rounds fractional rows", () => {
    expect(dragRange(-2, 999)).toEqual({ start: 0, end: GRID_ROWS - 1 });
    expect(dragRange(2.6, 5.2)).toEqual({ start: 3, end: 5 });
  });

  it("covers the whole grid span", () => {
    expect(GRID_START_MIN).toBe(480);
    expect(GRID_END_MIN).toBe(1320);
  });
});
