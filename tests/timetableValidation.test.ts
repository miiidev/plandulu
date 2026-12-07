import { describe, expect, it } from "vitest";
import {
  addDayOff,
  addMinutesToHhmm,
  busyIssues,
  classIssues,
  copyClassesToDays,
  dayOffIssues,
  defaultTimetable,
  duplicateClassToDays,
  durationMinutes,
  pasteClassAtSlot,
  skippedTimetable,
  sortBusy,
  timesOverlap,
  validateTimetable,
} from "@/lib/timetableValidation";
import type { Busy, Class, TimetableData } from "@/lib/schedule/types";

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

  it("rejects invalid busy blocks and days off", () => {
    const t = defaultTimetable();
    t.busy = [
      // Invalid date:
      { id: "b1", date: "2026-13-40", start: null, end: null, note: "" },
      // One time set, the other null:
      { id: "b2", date: "2026-12-10", start: "09:00", end: null, note: "" },
      // End not after start:
      { id: "b3", date: "2026-12-10", start: "10:00", end: "09:00", note: "" },
      // Note too long:
      { id: "b4", date: "2026-12-10", start: null, end: null, note: "x".repeat(201) },
    ];
    t.daysOff = ["not-a-date"];
    // 4 busy issues + 1 days-off issue + 1 from the final schema check.
    expect(validateTimetable(t)).toHaveLength(6);
  });

  it("accepts valid busy blocks and days off", () => {
    const t = defaultTimetable();
    t.busy = [
      { id: "b1", date: "2026-12-10", start: null, end: null, note: "Raya" },
      { id: "b2", date: "2026-12-11", start: "09:00", end: "12:00", note: "" },
    ];
    t.daysOff = ["2026-12-12"];
    expect(validateTimetable(t)).toEqual([]);
  });
});

describe("busyIssues", () => {
  it("accepts an all-day block (both times empty)", () => {
    expect(busyIssues({ date: "2026-12-10", start: null, end: null, note: "Raya" })).toEqual([]);
    expect(busyIssues({ date: "2026-12-10", start: "", end: "", note: "" })).toEqual([]);
  });

  it("accepts a timed block with end after start", () => {
    expect(busyIssues({ date: "2026-12-10", start: "09:00", end: "12:00", note: "" })).toEqual([]);
  });

  it("rejects end not after start", () => {
    expect(busyIssues({ date: "2026-12-10", start: "10:00", end: "09:00", note: "" })).toHaveLength(1);
    expect(busyIssues({ date: "2026-12-10", start: "10:00", end: "10:00", note: "" })).toHaveLength(1);
  });

  it("rejects one time filled and the other empty", () => {
    expect(busyIssues({ date: "2026-12-10", start: "09:00", end: "", note: "" })).toHaveLength(1);
    expect(busyIssues({ date: "2026-12-10", start: "", end: "10:00", note: "" })).toHaveLength(1);
  });

  it("rejects an invalid date", () => {
    expect(busyIssues({ date: "12/10", start: null, end: null, note: "" })).toHaveLength(1);
    expect(busyIssues({ date: "", start: null, end: null, note: "" })).toHaveLength(1);
  });

  it("rejects a note over 200 characters", () => {
    expect(busyIssues({ date: "2026-12-10", start: null, end: null, note: "x".repeat(201) })).toHaveLength(1);
    expect(busyIssues({ date: "2026-12-10", start: null, end: null, note: "x".repeat(200) })).toEqual([]);
  });
});

describe("days off helpers", () => {
  it("addDayOff deduplicates and sorts", () => {
    expect(addDayOff([], "2026-12-12")).toEqual(["2026-12-12"]);
    expect(addDayOff(["2026-12-12"], "2026-12-12")).toEqual(["2026-12-12"]);
    expect(addDayOff(["2026-12-15", "2026-12-11"], "2026-12-12")).toEqual([
      "2026-12-11",
      "2026-12-12",
      "2026-12-15",
    ]);
  });

  it("dayOffIssues rejects invalid and duplicate dates", () => {
    expect(dayOffIssues("2026-12-12", [])).toEqual([]);
    expect(dayOffIssues("bad", [])).toHaveLength(1);
    expect(dayOffIssues("2026-12-12", ["2026-12-12"])).toHaveLength(1);
  });
});

describe("sortBusy", () => {
  it("sorts by date, then start, with all-day first", () => {
    const sorted = sortBusy([
      { id: "a", date: "2026-12-11", start: "09:00", end: "10:00", note: "" },
      { id: "b", date: "2026-12-10", start: "13:00", end: "14:00", note: "" },
      { id: "c", date: "2026-12-10", start: null, end: null, note: "All day" },
      { id: "d", date: "2026-12-10", start: "08:00", end: "09:00", note: "" },
    ]);
    expect(sorted.map((b) => b.id)).toEqual(["c", "d", "b", "a"]);
  });

  it("does not mutate the input", () => {
    const busy: Busy[] = [
      { id: "a", date: "2026-12-11", start: "09:00", end: "10:00", note: "" },
      { id: "b", date: "2026-12-10", start: "13:00", end: "14:00", note: "" },
    ];
    sortBusy(busy);
    expect(busy.map((b) => b.id)).toEqual(["a", "b"]);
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

describe("duplicateClassToDays", () => {
  it("duplicates a single class non-destructively and skips conflicting days", () => {
    const existing = [
      cls("a", 0, "09:00", "11:00", "CMSK 1715"),
      cls("b", 2, "10:00", "12:00", "BEN 3223"), // overlaps Wed 09:00-11:00
    ];
    let n = 0;
    const res = duplicateClassToDays(
      existing[0],
      [1, 2, 4],
      existing,
      () => `dup-${++n}`,
    );
    expect(res.added.map((c) => c.day)).toEqual([1, 4]);
    expect(res.added[0]).toEqual({
      id: "dup-1",
      day: 1,
      start: "09:00",
      end: "11:00",
      name: "CMSK 1715",
    });
    expect(res.skipped).toHaveLength(1);
    expect(res.skipped[0].day).toBe(2);
    expect(res.skipped[0].reason).toContain("BEN 3223");
  });
});

describe("pasteClassAtSlot", () => {
  it("preserves source duration when pasting at a new day and start time", () => {
    expect(durationMinutes("09:00", "10:30")).toBe(90);
    expect(addMinutesToHhmm("14:00", 90)).toBe("15:30");

    const source = cls("a", 0, "09:00", "10:30", "CMSK 1715");
    const res = pasteClassAtSlot(source, { day: 3, start: "14:00" }, [source], () => "p1");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.created).toEqual({
        id: "p1",
        day: 3,
        start: "14:00",
        end: "15:30",
        name: "CMSK 1715",
      });
    }
  });

  it("rejects pasting onto an overlapping slot and supports explicit end time", () => {
    const existing = [cls("a", 0, "09:00", "11:00", "CMSK 1715")];
    const conflict = pasteClassAtSlot(existing[0], { day: 0, start: "10:00" }, existing);
    expect(conflict.ok).toBe(false);

    const custom = pasteClassAtSlot(
      existing[0],
      { day: 1, start: "14:00", end: "15:00" },
      existing,
      () => "p2",
    );
    expect(custom.ok).toBe(true);
    if (custom.ok) {
      expect(custom.created.end).toBe("15:00");
    }
  });
});
