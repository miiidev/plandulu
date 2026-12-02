import { describe, expect, it } from "vitest";
import {
  classIssues,
  copyClassesToDays,
  defaultTimetable,
  skippedTimetable,
  timesOverlap,
  validateTimetable,
} from "@/lib/timetableValidation";
import type { Class, TimetableData } from "@/lib/schedule/types";

const cls = (
  id: string,
  day: number,
  start: string,
  end: string,
  name = `Class ${id}`,
): Class => ({ id, day, start, end, name });

const timetableWith = (classes: Class[]): TimetableData => ({
  ...defaultTimetable(),
  classes,
});

describe("timesOverlap", () => {
  it("detects partial and contained overlaps", () => {
    expect(timesOverlap("09:00", "11:00", "10:00", "12:00")).toBe(true);
    expect(timesOverlap("09:00", "13:00", "10:00", "11:00")).toBe(true);
  });

  it("allows touching and disjoint ranges", () => {
    expect(timesOverlap("09:00", "10:00", "10:00", "11:00")).toBe(false);
    expect(timesOverlap("09:00", "10:00", "11:00", "12:00")).toBe(false);
  });
});

describe("classIssues", () => {
  it("accepts a valid class", () => {
    expect(classIssues({ day: 1, start: "09:00", end: "10:00", name: "Math" }, [])).toEqual([]);
  });

  it("rejects end before or equal to start", () => {
    expect(
      classIssues({ day: 1, start: "10:00", end: "10:00", name: "Math" }, []),
    ).toHaveLength(1);
    expect(
      classIssues({ day: 1, start: "11:00", end: "10:00", name: "Math" }, []),
    ).toHaveLength(1);
  });

  it("rejects empty or too-long names", () => {
    expect(classIssues({ day: 1, start: "09:00", end: "10:00", name: "   " }, [])).toHaveLength(1);
    expect(
      classIssues({ day: 1, start: "09:00", end: "10:00", name: "x".repeat(101) }, []),
    ).toHaveLength(1);
  });

  it("rejects overlaps on the same day only", () => {
    const existing = [cls("a", 1, "10:00", "12:00")];
    expect(
      classIssues({ day: 1, start: "11:00", end: "13:00", name: "New" }, existing),
    ).toHaveLength(1);
    // Different day: fine.
    expect(
      classIssues({ day: 2, start: "11:00", end: "13:00", name: "New" }, existing),
    ).toEqual([]);
    // Touching: fine.
    expect(
      classIssues({ day: 1, start: "12:00", end: "13:00", name: "New" }, existing),
    ).toEqual([]);
  });

  it("ignores the class being edited (excludeId)", () => {
    const existing = [cls("a", 1, "10:00", "12:00")];
    expect(
      classIssues({ day: 1, start: "10:00", end: "12:00", name: "Edit" }, existing, "a"),
    ).toEqual([]);
  });
});

describe("validateTimetable", () => {
  it("accepts the default and skipped timetables", () => {
    expect(validateTimetable(defaultTimetable())).toEqual([]);
    expect(validateTimetable(skippedTimetable())).toEqual([]);
  });

  it("rejects a study window that ends before it starts", () => {
    const t = defaultTimetable();
    t.studyWindow = { start: "22:00", end: "08:00" };
    expect(validateTimetable(t)).toHaveLength(1);
  });

  it("rejects max hours outside 1..12 or non-integers", () => {
    for (const bad of [0, 13, 2.5, NaN]) {
      const t = defaultTimetable();
      t.maxHoursPerDay = bad;
      expect(validateTimetable(t).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("rejects overlapping classes on one day, once per pair", () => {
    const t = timetableWith([
      cls("a", 1, "09:00", "11:00"),
      cls("b", 1, "10:00", "12:00"),
    ]);
    expect(validateTimetable(t)).toHaveLength(1);
  });

  it("allows identical times on different days", () => {
    const t = timetableWith([
      cls("a", 1, "09:00", "11:00"),
      cls("b", 2, "09:00", "11:00"),
    ]);
    expect(validateTimetable(t)).toEqual([]);
  });

  it("rejects a class whose end is not after its start", () => {
    const t = timetableWith([cls("a", 1, "10:00", "09:00")]);
    expect(validateTimetable(t).length).toBeGreaterThanOrEqual(1);
  });
});

describe("copyClassesToDays", () => {
  it("copies to every target day with fresh ids", () => {
    const source = [cls("a", 0, "09:00", "10:00"), cls("b", 0, "11:00", "12:00")];
    let n = 0;
    const copies = copyClassesToDays(source, [2, 4], () => `new-${++n}`);

    expect(copies).toHaveLength(4);
    expect(copies.map((c) => c.day)).toEqual([2, 2, 4, 4]);
    expect(new Set(copies.map((c) => c.id)).size).toBe(4);
    expect(copies[0]).toEqual({
      id: "new-1",
      day: 2,
      start: "09:00",
      end: "10:00",
      name: "Class a",
    });
  });

  it("keeps names and times from the source", () => {
    const source = [cls("a", 0, "14:00", "16:00", "Lab")];
    const copies = copyClassesToDays(source, [3], () => "x");
    expect(copies[0].name).toBe("Lab");
    expect(copies[0].start).toBe("14:00");
    expect(copies[0].end).toBe("16:00");
  });
});
