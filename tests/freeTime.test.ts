import { describe, expect, it } from "vitest";
import {
  effectiveTimetable,
  freeBlocksForDay,
  usableMinutes,
} from "@/lib/schedule/freeTime";
import { toMinutes } from "@/lib/schedule/time";
import { timetable } from "./helpers";

// Weekdays in December 2026: 3 Dec is Thursday (day 3).

describe("effectiveTimetable", () => {
  it("uses the stored rules for a real timetable", () => {
    const et = effectiveTimetable(
      timetable({ maxHoursPerDay: 5, studyWindow: { start: "09:00", end: "18:00" } }),
    );
    expect(et.studyWindow).toEqual({ start: "09:00", end: "18:00" });
    expect(et.maxHoursFor("2026-12-03")).toBe(5);
  });

  it("uses 3 h on weekdays and 4 h on weekends when skipped or missing", () => {
    for (const t of [timetable({ skipped: true }), null]) {
      const et = effectiveTimetable(t);
      expect(et.maxHoursFor("2026-12-04")).toBe(3); // Friday
      expect(et.maxHoursFor("2026-12-05")).toBe(4); // Saturday
      expect(et.maxHoursFor("2026-12-06")).toBe(4); // Sunday
    }
  });

  it("ignores classes when the timetable is skipped", () => {
    const et = effectiveTimetable(
      timetable({
        skipped: true,
        classes: [{ id: "c1", day: 3, start: "14:00", end: "16:00", name: "Lecture" }],
      }),
    );
    const blocks = freeBlocksForDay(et, "2026-12-03");
    expect(blocks).toEqual([{ start: 480, end: 1320 }]); // full 08:00–22:00
  });
});

describe("freeBlocksForDay", () => {
  it("returns the study window by default", () => {
    const blocks = freeBlocksForDay(effectiveTimetable(timetable()), "2026-12-04");
    expect(blocks).toEqual([{ start: 480, end: 1320 }]);
  });

  it("subtracts a class on that weekday", () => {
    const et = effectiveTimetable(
      timetable({
        classes: [{ id: "c1", day: 3, start: "14:00", end: "16:00", name: "Lecture" }],
      }),
    );
    const blocks = freeBlocksForDay(et, "2026-12-03");
    expect(blocks).toEqual([
      { start: 480, end: 840 }, // 08:00–14:00
      { start: 960, end: 1320 }, // 16:00–22:00
    ]);
  });

  it("drops the whole day on daysOff", () => {
    const et = effectiveTimetable(timetable({ daysOff: ["2026-12-04"] }));
    expect(freeBlocksForDay(et, "2026-12-04")).toEqual([]);
  });

  it("drops the whole day for an all-day busy block (null times)", () => {
    const et = effectiveTimetable(
      timetable({
        busy: [{ id: "b1", date: "2026-12-04", start: null, end: null, note: "Raya" }],
      }),
    );
    expect(freeBlocksForDay(et, "2026-12-04")).toEqual([]);
  });

  it("subtracts a timed busy block", () => {
    const et = effectiveTimetable(
      timetable({
        busy: [{ id: "b1", date: "2026-12-04", start: "12:00", end: "13:00", note: "Lunch" }],
      }),
    );
    const blocks = freeBlocksForDay(et, "2026-12-04");
    expect(blocks).toEqual([
      { start: 480, end: 720 },
      { start: 780, end: 1320 },
    ]);
  });

  it("subtracts reserved sessions", () => {
    const blocks = freeBlocksForDay(effectiveTimetable(timetable()), "2026-12-04", {
      reserved: [{ start: toMinutes("09:00"), end: toMinutes("10:00") }],
    });
    expect(blocks).toEqual([
      { start: 480, end: 540 },
      { start: 600, end: 1320 },
    ]);
  });

  it("removes everything before now, rounded up to the next 15 minutes", () => {
    const blocks = freeBlocksForDay(effectiveTimetable(timetable()), "2026-12-03", {
      nowMinutes: toMinutes("10:07"),
    });
    expect(blocks).toEqual([{ start: 615, end: 1320 }]); // starts at 10:15
  });

  it("keeps only blocks of at least 45 minutes", () => {
    const et = effectiveTimetable(
      timetable({
        studyWindow: { start: "08:00", end: "09:00" },
        busy: [{ id: "b1", date: "2026-12-04", start: "08:10", end: "08:50", note: "X" }],
      }),
    );
    expect(freeBlocksForDay(et, "2026-12-04")).toEqual([]); // 10 + 10 min remain
  });
});

describe("usableMinutes", () => {
  it("sums block lengths", () => {
    const et = effectiveTimetable(
      timetable({
        classes: [{ id: "c1", day: 3, start: "14:00", end: "16:00", name: "Lecture" }],
      }),
    );
    expect(usableMinutes(freeBlocksForDay(et, "2026-12-03"))).toBe(720); // 12 h
  });
});
