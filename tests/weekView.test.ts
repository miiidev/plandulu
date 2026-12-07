import { describe, expect, it } from "vitest";
import { hhmmToMinutes } from "@/lib/nowView";
import { weekView } from "@/lib/weekView";
import type { PlanData, ScheduleStep, TimetableData } from "@/lib/schedule/types";

const timetable = (classes: TimetableData["classes"] = []): TimetableData => ({
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 4,
  breakMinutes: 0,
  preferredTime: null,
  classes,
  daysOff: [],
  busy: [],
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

const planData = (steps: ScheduleStep[]): PlanData => ({
  version: 1,
  source: "manual",
  model: null,
  deliverables: [],
  rubric: [],
  format_requirements: { word_count: null, citation_style: null, other: null },
  warnings: [],
  steps,
  settings: { bufferDays: 0 },
});

const plan = (
  id: string,
  steps: ScheduleStep[],
  variant: "tinted" | "outlined" = "tinted",
) => ({ id, data: planData(steps), label: id, variant });

const session = (
  id: string,
  date: string,
  start: string,
  end: string,
  done = false,
) => ({ id, date, start, end, done });

// 2026-12-10 is a Thursday; its week runs Mon 2026-12-07 … Sun 2026-12-13.

describe("weekView", () => {
  it("builds the Monday-start week of today with 7 days", () => {
    // 2026-12-06 is a Sunday (weekday 6): its week starts Mon 2026-11-30.
    const result = weekView({
      plans: [plan("p1", [])],
      timetable: timetable(),
      today: "2026-12-06",
      nowMin: 600,
    });
    expect(result.weekStart).toBe("2026-11-30");
    expect(result.days).toHaveLength(7);
    expect(result.days[0].date).toBe("2026-11-30");
    expect(result.days[6].date).toBe("2026-12-06");
    expect(result.days.map((d) => d.isToday)).toEqual([
      false, false, false, false, false, false, true,
    ]);
  });

  it("places blocks on their day columns with a shared window", () => {
    const result = weekView({
      plans: [
        plan("p1", [
          step("s1", [
            session("a", "2026-12-09", "14:00", "16:00"), // Wednesday
            session("b", "2026-12-10", "09:00", "10:00", true), // Thursday done
          ]),
        ]),
      ],
      timetable: timetable([
        { id: "c1", day: 0, start: "08:00", end: "09:00", name: "Mon class" },
      ]),
      today: "2026-12-10",
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.weekStart).toBe("2026-12-07");
    expect(result.days[2].blocks.map((b) => b.title)).toEqual(["Step s1"]);
    expect(result.days[3].blocks.map((b) => b.kind)).toEqual(["done"]);
    expect(result.days[0].blocks.map((b) => b.kind)).toEqual(["class"]);
    // Window: the default 8:00-22:00 grid (blocks never shrink it).
    expect(result.windowStart).toBe(8 * 60);
    expect(result.windowEnd).toBe(22 * 60);
  });

  it("promotes a hero only on today, never on other days", () => {
    const result = weekView({
      plans: [
        plan("p1", [
          step("s1", [
            session("a", "2026-12-09", "14:00", "16:00"), // future day
            session("b", "2026-12-10", "15:00", "17:00"), // today
          ]),
        ]),
      ],
      timetable: timetable(),
      today: "2026-12-10",
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.hero?.id).toBe("b");
    // The future day's session stays a plain session block.
    expect(result.days[2].blocks[0].kind).toBe("session");
    expect(result.days[3].blocks.map((b) => b.kind)).toEqual(["hero"]);
  });

  it("returns no hero when today has nothing left", () => {
    const result = weekView({
      plans: [plan("p1", [step("s1", [session("a", "2026-12-10", "09:00", "10:00", true)])])],
      timetable: timetable(),
      today: "2026-12-10",
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.hero).toBeNull();
  });

  it("tags blocks with their plan and alternating visual variants", () => {
    const result = weekView({
      plans: [
        plan("p1", [step("s1", [session("a", "2026-12-09", "10:00", "11:00")])], "tinted"),
        plan("p2", [step("s2", [session("b", "2026-12-09", "12:00", "13:00")])], "outlined"),
      ],
      timetable: timetable(),
      today: "2026-12-10",
      nowMin: 600,
    });
    const wednesday = result.days[2].blocks.filter((b) => b.kind === "session");
    expect(wednesday).toHaveLength(2);
    expect(wednesday[0]).toMatchObject({
      planId: "p1",
      courseTag: "p1",
      visualVariant: "tinted",
    });
    expect(wednesday[1]).toMatchObject({
      planId: "p2",
      courseTag: "p2",
      visualVariant: "outlined",
    });
  });

  it("counts weekend and later sessions and done totals", () => {
    const result = weekView({
      plans: [
        plan("p1", [
          step("s1", [
            session("a", "2026-12-12", "10:00", "11:00"), // Saturday
            session("b", "2026-12-13", "10:00", "11:00"), // Sunday
            session("c", "2026-12-18", "10:00", "11:00"), // Next Friday
            session("d", "2026-12-09", "10:00", "11:00", true), // done
            session("e", "2026-12-10", "10:00", "11:00"), // this week, weekday
          ]),
        ]),
      ],
      timetable: timetable(),
      today: "2026-12-10",
      nowMin: hhmmToMinutes("13:00"),
    });
    expect(result.weekendCount).toBe(2);
    expect(result.laterCount).toBe(1);
    expect(result.totalSessions).toBe(5);
    expect(result.doneSessions).toBe(1);
  });

  it("extends the window around early and late blocks across days", () => {
    const result = weekView({
      plans: [
        plan("p1", [step("s1", [session("a", "2026-12-08", "22:30", "23:30")])]),
      ],
      timetable: timetable([
        { id: "c9", day: 4, start: "07:15", end: "08:15", name: "Early" },
      ]),
      today: "2026-12-10",
      nowMin: 480,
    });
    expect(result.windowStart).toBe(7 * 60);
    expect(result.windowEnd).toBe(24 * 60);
  });

  it("emits each timetable class once with multiple plans and still shows classes when empty", () => {
    const tt = timetable([
      { id: "c1", day: 0, start: "09:00", end: "11:00", name: "CMSK 1715" },
    ]);
    const multi = weekView({
      plans: [
        plan("p1", [step("s1", [session("a", "2026-12-09", "10:00", "11:00")])], "tinted"),
        plan("p2", [step("s2", [session("b", "2026-12-09", "12:00", "13:00")])], "outlined"),
      ],
      timetable: tt,
      today: "2026-12-10",
      nowMin: 600,
    });
    expect(multi.days[0].blocks.filter((b) => b.kind === "class")).toHaveLength(1);

    const empty = weekView({
      plans: [],
      timetable: tt,
      today: "2026-12-10",
      nowMin: 600,
    });
    expect(empty.days[0].blocks.filter((b) => b.kind === "class")).toHaveLength(1);
  });

  it("supports weekOffset navigation, attaches deadlines to due days, and propagates course colors", () => {
    const duePlanData: PlanData = {
      ...planData([
        step("s1", [session("a", "2026-12-16", "10:00", "12:00")]),
      ]),
      color: "teal",
      deliverables: [
        {
          id: "d1",
          name: "Final report",
          due_date: "2026-12-18",
          due_time: null,
          due_date_assumed: false,
          date_confirmed: true,
          weight_percent: 60,
        },
      ],
    };

    const nextWeek = weekView({
      plans: [
        {
          id: "p1",
          data: duePlanData,
          label: "BEN 3223",
          variant: "tinted",
          color: "teal",
        },
      ],
      timetable: timetable(),
      today: "2026-12-10",
      nowMin: 600,
      weekOffset: 1,
    });

    expect(nextWeek.weekStart).toBe("2026-12-14");
    expect(nextWeek.isCurrentWeek).toBe(false);
    expect(nextWeek.hero).toBeNull();
    // Wed 2026-12-16 session carries the teal course color
    const wed = nextWeek.days[2];
    expect(wed.date).toBe("2026-12-16");
    expect(wed.blocks[0]).toMatchObject({
      kind: "session",
      courseColor: "teal",
    });
    // Fri 2026-12-18 carries the deadline badge
    const fri = nextWeek.days[4];
    expect(fri.date).toBe("2026-12-18");
    expect(fri.deadlines).toHaveLength(1);
    expect(fri.deadlines[0]).toMatchObject({
      planId: "p1",
      deliverableId: "d1",
      deliverableName: "Final report",
      courseTag: "BEN 3223",
      courseColor: "teal",
    });
  });
});
