import { describe, expect, it } from "vitest";
import {
  DAY_END_MIN,
  DAY_START_MIN,
  dayTimeline,
  formatGapMinutes,
  freeGaps,
  hhmmToMinutes,
  mergeDayTimelines,
  type TimelineBlock,
} from "@/lib/nowView";
import type { ScheduleStep, TimetableData } from "@/lib/schedule/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const timetable = (overrides: Partial<TimetableData> = {}): TimetableData => ({
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 4,
  breakMinutes: 0,
  preferredTime: null,
  classes: [
    { id: "c1", day: 3, start: "11:00", end: "13:00", name: "CMSK 1715" },
    { id: "c2", day: 2, start: "14:00", end: "16:00", name: "BEN 3223" },
  ],
  daysOff: [],
  busy: [],
  ...overrides,
});

const step = (id: string, sessions: ScheduleStep["sessions"]): ScheduleStep => ({
  id,
  order: 1,
  title: `Step ${id}`,
  est_hours: 2,
  linked_criterion: null,
  deliverable_id: null,
  uncertain: false,
  done: false,
  unscheduled_hours: 0,
  sessions,
});

const session = (id: string, start: string, end: string, done = false) => ({
  id,
  date: "2026-12-10",
  start,
  end,
  done,
});

// ---------------------------------------------------------------------------
// hhmmToMinutes
// ---------------------------------------------------------------------------

describe("hhmmToMinutes", () => {
  it("converts HH:MM to minutes of day", () => {
    expect(hhmmToMinutes("00:00")).toBe(0);
    expect(hhmmToMinutes("08:00")).toBe(480);
    expect(hhmmToMinutes("13:38")).toBe(818);
    expect(hhmmToMinutes("23:59")).toBe(1439);
  });
});

// ---------------------------------------------------------------------------
// dayTimeline
// ---------------------------------------------------------------------------

describe("dayTimeline", () => {
  it("places classes, busy blocks and sessions on one grid", () => {
    const steps = [
      step("s1", [session("a", "14:00", "16:00", true)]),
      step("s2", [session("b", "16:10", "18:10")]),
    ];
    const result = dayTimeline({
      steps,
      timetable: timetable({
        classes: [{ id: "c1", day: 3, start: "09:00", end: "10:00", name: "Class" }],
      }),
      date: "2026-12-10",
      dayOfWeek: 3, // Thursday 2026-12-10
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.blocks.map((b) => b.kind)).toEqual([
      "class",
      "done",
      "hero",
    ]);
    expect(result.hero?.id).toBe("b");
    expect(result.windowStart).toBe(DAY_START_MIN);
    expect(result.windowEnd).toBe(DAY_END_MIN);
  });

  it("picks an in-progress session as the hero", () => {
    const steps = [step("s1", [session("a", "13:00", "15:00")])];
    const result = dayTimeline({
      steps,
      timetable: null,
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: hhmmToMinutes("14:00"),
    });
    expect(result.hero?.id).toBe("a");
    expect(result.hero?.kind).toBe("hero");
  });

  it("does not pick a fully past not-done session as hero", () => {
    const steps = [step("s1", [session("a", "09:00", "10:00")])];
    const result = dayTimeline({
      steps,
      timetable: null,
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.hero).toBeNull();
    expect(result.blocks[0].kind).toBe("session");
  });

  it("returns no hero when nothing remains today", () => {
    const steps = [step("s1", [session("a", "09:00", "10:00", true)])];
    const result = dayTimeline({
      steps,
      timetable: null,
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.hero).toBeNull();
    expect(result.blocks[0].kind).toBe("done");
  });

  it("ignores sessions on other days and classes on other weekdays", () => {
    const result = dayTimeline({
      steps: [],
      timetable: timetable(), // c1 is Thursday, c2 is Wednesday
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: 480,
    });
    expect(result.blocks.map((b) => b.title)).toEqual(["CMSK 1715"]);

    const other = dayTimeline({
      steps: [step("s1", [{ ...session("a", "14:00", "15:00"), date: "2026-12-11" }])],
      timetable: timetable(),
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: 480,
    });
    expect(other.blocks.map((b) => b.title)).toEqual(["CMSK 1715"]);
  });

  it("treats all-day busy as covering the default window", () => {
    const result = dayTimeline({
      steps: [],
      timetable: timetable({
        classes: [],
        busy: [{ id: "b1", date: "2026-12-10", start: null, end: null, note: " Raya " }],
      }),
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: 600,
    });
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]).toMatchObject({
      kind: "busy",
      title: "Raya",
      startMin: DAY_START_MIN,
      endMin: DAY_END_MIN,
    });
  });

  it("extends the window hour-aligned around early and late blocks", () => {
    const result = dayTimeline({
      steps: [step("s1", [session("a", "22:30", "23:30")])],
      timetable: timetable({
        classes: [{ id: "c9", day: 3, start: "07:30", end: "08:30", name: "Early" }],
      }),
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: 480,
    });
    expect(result.windowStart).toBe(7 * 60);
    expect(result.windowEnd).toBe(24 * 60);
  });
});

// ---------------------------------------------------------------------------
// freeGaps
// ---------------------------------------------------------------------------

const block = (start: string, end: string): TimelineBlock => ({
  kind: "class",
  id: `${start}-${end}`,
  stepId: null,
  title: "x",
  start,
  end,
  startMin: hhmmToMinutes(start),
  endMin: hhmmToMinutes(end),
});

describe("freeGaps", () => {
  it("returns the gaps between blocks up to the window end", () => {
    const blocks = [block("10:00", "11:00"), block("13:00", "14:00")];
    const gaps = freeGaps(blocks, hhmmToMinutes("09:00"), hhmmToMinutes("18:00"));
    expect(gaps).toEqual([
      { startMin: 540, endMin: 600 }, // 09:00-10:00
      { startMin: 660, endMin: 780 }, // 11:00-13:00
      { startMin: 840, endMin: 1080 }, // 14:00-18:00
    ]);
  });

  it("skips gaps below the minimum and overlaps from the now-line", () => {
    const blocks = [block("09:00", "11:00"), block("11:20", "12:00")];
    // From 10:30 (inside the first block): gap 11:00-11:20 is 20m -> skipped.
    const gaps = freeGaps(blocks, hhmmToMinutes("10:30"), hhmmToMinutes("12:00"));
    expect(gaps).toHaveLength(0);
  });

  it("handles overlapping blocks by advancing the cursor", () => {
    const blocks = [block("09:00", "12:00"), block("10:00", "11:00")];
    const gaps = freeGaps(blocks, hhmmToMinutes("08:00"), hhmmToMinutes("13:00"));
    expect(gaps).toEqual([{ startMin: 480, endMin: 540 }, { startMin: 720, endMin: 780 }]);
  });

  it("returns the whole span free when there are no blocks", () => {
    const gaps = freeGaps([], 480, 600);
    expect(gaps).toEqual([{ startMin: 480, endMin: 600 }]);
  });
});

// ---------------------------------------------------------------------------
// formatGapMinutes
// ---------------------------------------------------------------------------

describe("formatGapMinutes", () => {
  it("formats hours, minutes and combinations", () => {
    expect(formatGapMinutes(45)).toBe("45m");
    expect(formatGapMinutes(60)).toBe("1h");
    expect(formatGapMinutes(110)).toBe("1h 50m");
    expect(formatGapMinutes(180)).toBe("3h");
  });
});

// ---------------------------------------------------------------------------
// mergeDayTimelines (multi-plan shared timetable dedupe)
// ---------------------------------------------------------------------------

describe("mergeDayTimelines", () => {
  it("keeps shared class and busy blocks once across multiple plans", () => {
    const tt = timetable({
      busy: [{ id: "b1", date: "2026-12-10", start: "17:00", end: "18:00", note: "Meeting" }],
    });
    const t1 = dayTimeline({
      steps: [step("s1", [session("a", "14:00", "16:00")])],
      timetable: tt,
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: hhmmToMinutes("13:00"),
      plan: { id: "p1", label: "BEN 3223", variant: "tinted" },
    });
    const t2 = dayTimeline({
      steps: [step("s2", [session("b", "19:00", "21:00")])],
      timetable: tt,
      date: "2026-12-10",
      dayOfWeek: 3,
      nowMin: hhmmToMinutes("13:00"),
      plan: { id: "p2", label: "STAT 2101", variant: "outlined" },
    });
    const merged = mergeDayTimelines([t1, t2]);
    expect(merged.blocks.filter((b) => b.kind === "class")).toHaveLength(1);
    expect(merged.blocks.filter((b) => b.kind === "busy")).toHaveLength(1);
    expect(merged.hero?.id).toBe("a");
    expect(merged.blocks.filter((b) => b.kind === "session").map((b) => b.id)).toEqual(["b"]);
  });
});
