import { describe, expect, it } from "vitest";
import {
  groupSessions,
  needsDateDeliverables,
  overloadFromSteps,
  progressByDeliverable,
  sessionIsPast,
} from "@/lib/planView";
import type { ScheduleDeliverable, ScheduleStep } from "@/lib/schedule/types";
import { step, session } from "./helpers";

const deliverables: ScheduleDeliverable[] = [
  { id: "d1", name: "Report", due_date: "2026-12-18", due_time: null, date_confirmed: true },
  { id: "d2", name: "Slides", due_date: null, due_time: null, date_confirmed: false },
];

// December 2026: 3 Dec is Thursday, 17 Dec is Thursday, 20 Dec is Sunday.
const steps: ScheduleStep[] = [
  step("s1", 1, 4, "d1", {
    sessions: [
      session("s1-1", "2026-12-02", "09:00", "10:00", true), // past, done
      session("s1-2", "2026-12-03", "08:00", "09:00", false), // past (before now), not done -> overdue
      session("s1-3", "2026-12-03", "14:00", "15:00", false), // today, later
      session("s1-4", "2026-12-10", "08:00", "09:00", false), // upcoming
      session("s1-5", "2026-12-30", "08:00", "09:00", false), // later (> 14 days)
    ],
    unscheduled_hours: 2,
  }),
  step("s2", 2, 2, "d1", { sessions: [session("s2-1", "2026-12-03", "09:00", "10:00", true)] }),
  step("s3", 3, 3, null, { unscheduled_hours: 1 }), // no deliverable
];

describe("sessionIsPast", () => {
  const today = "2026-12-03";
  it("treats earlier dates and earlier times today as past", () => {
    expect(sessionIsPast(session("x", "2026-12-02", "20:00", "21:00"), today, "10:00")).toBe(true);
    expect(sessionIsPast(session("x", "2026-12-03", "08:00", "09:00"), today, "10:00")).toBe(true);
    expect(sessionIsPast(session("x", "2026-12-03", "08:00", "10:00"), today, "10:00")).toBe(true);
  });

  it("treats later times today and future dates as not past", () => {
    expect(sessionIsPast(session("x", "2026-12-03", "10:00", "11:00"), today, "10:00")).toBe(false);
    expect(sessionIsPast(session("x", "2026-12-04", "08:00", "09:00"), today, "10:00")).toBe(false);
  });
});

describe("groupSessions", () => {
  const groups = groupSessions(steps, "2026-12-03", "10:00");

  it("puts past not-done sessions into overdue (done past ones stay put)", () => {
    expect(groups.overdue.map((r) => r.session.id)).toEqual(["s1-2"]);
  });

  it("groups today's sessions; past done ones are history", () => {
    // s1-1 (2026-12-02, done) and s2-1 (today 09:00-10:00, done, now 10:00)
    // are past: not in any list. Only s1-3 is later today.
    expect(groups.today.map((r) => r.session.id)).toEqual(["s1-3"]);
  });

  it("groups upcoming days within 14 days", () => {
    expect(groups.upcoming.map((g) => g.date)).toEqual(["2026-12-10"]);
    expect(groups.upcoming[0].rows.map((r) => r.session.id)).toEqual(["s1-4"]);
  });

  it("puts days beyond 14 days into later", () => {
    expect(groups.later.map((g) => g.date)).toEqual(["2026-12-30"]);
  });
});

describe("overloadFromSteps", () => {
  it("sums unscheduled hours per deliverable, ignoring null-deliverable steps", () => {
    expect(overloadFromSteps(deliverables, steps)).toEqual([
      { deliverableId: "d1", hoursShort: 2 },
    ]);
  });

  it("returns nothing when everything fits", () => {
    expect(overloadFromSteps(deliverables, [{ ...steps[0], unscheduled_hours: 0 }])).toEqual([]);
  });
});

describe("needsDateDeliverables", () => {
  it("lists deliverables with no date or an unconfirmed date", () => {
    expect(needsDateDeliverables(deliverables)).toEqual([
      { id: "d2", name: "Slides" },
    ]);
  });
});

describe("progressByDeliverable", () => {
  it("counts done sessions and finished steps", () => {
    const finished = step("s4", 4, 2, "d2", {
      done: true,
      sessions: [session("s4-1", "2026-12-03", "08:00", "09:00", false)],
    });
    const map = progressByDeliverable([...steps, finished]);
    // d1: total 6 (4 + 2); s1 has 1h done, s2's only session is done so the
    // step is finished and counts fully (est 2h) per the handover's rule.
    expect(map.get("d1")).toEqual({ doneHours: 3, totalHours: 6 });
    // d2: finished step counts fully.
    expect(map.get("d2")).toEqual({ doneHours: 2, totalHours: 2 });
    // Steps without a deliverable are not tracked.
    expect(map.has(undefined as unknown as string)).toBe(false);
  });
});
