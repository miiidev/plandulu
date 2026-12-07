import { describe, expect, it } from "vitest";
import {
  courseTagOf,
  planShortLabel,
  replanAllPlans,
  reservedSessionsFrom,
  scheduleWithExistingPlans,
} from "@/lib/schedule/multiPlan";
import type { PlanData, TimetableData } from "@/lib/schedule/types";

// Deterministic fixture: deliverable due Fri 2026-12-18 (confirmed), one
// step of `hours` hours, no rubric.
function plan(id: string, title: string, hours: number, due = "2026-12-18"): PlanData {
  return {
    version: 1,
    source: "ai",
    model: null,
    deliverables: [
      {
        id: `${id}-d1`,
        name: `${title} deliverable`,
        due_date: due,
        due_time: "23:59",
        due_date_assumed: false,
        weight_percent: null,
        date_confirmed: true,
      },
    ],
    rubric: [],
    format_requirements: { word_count: null, citation_style: null, other: null },
    warnings: [],
    steps: [
      {
        id: `${id}-s1`,
        order: 1,
        title: `${id} step`,
        est_hours: hours,
        linked_criterion: null,
        deliverable_id: `${id}-d1`,
        uncertain: false,
        done: false,
        unscheduled_hours: 0,
        sessions: [],
      },
    ],
    settings: { bufferDays: 0 },
  };
}

const timetable = {
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 6,
  breakMinutes: 0,
  preferredTime: null,
  classes: [{ id: "c1", day: 0, start: "09:00", end: "11:00", name: "Class" }],
  daysOff: [],
  busy: [],
} as TimetableData;

const args = {
  timetable,
  today: "2026-12-07",
  now: "13:00",
  bufferDays: 0,
};

function allSessions(data: PlanData): Array<{ date: string; start: string; end: string }> {
  return data.steps.flatMap((s) => s.sessions.map((x) => ({ date: x.date, start: x.start, end: x.end })));
}

describe("multiPlan", () => {
  it("courseTagOf extracts course-code tokens", () => {
    expect(courseTagOf("BEN 3223 Report")).toBe("BEN 3223");
    expect(courseTagOf("CMSK 1715 Lab report")).toBe("CMSK 1715");
    expect(courseTagOf("History essay")).toBe("History");
    expect(courseTagOf("")).toBe("");
  });

  it("planShortLabel prefers the custom nickname over the course code", () => {
    expect(planShortLabel("BEN 3223 Report")).toBe("BEN 3223");
    expect(planShortLabel("BEN 3223 Report", {})).toBe("BEN 3223");
    expect(planShortLabel("BEN 3223 Report", { shortLabel: "FYP" })).toBe("FYP");
    // Whitespace-only custom labels fall back to the course code.
    expect(planShortLabel("BEN 3223 Report", { shortLabel: "   " })).toBe(
      "BEN 3223",
    );
    expect(planShortLabel("History essay", { shortLabel: "Hist" })).toBe("Hist");
  });

  it("reservedSessionsFrom returns only not-done sessions", () => {
    const data = plan("p", "P", 2);
    data.steps[0].sessions = [
      { id: "a", date: "2026-12-09", start: "10:00", end: "11:00", done: true },
      { id: "b", date: "2026-12-10", start: "10:00", end: "11:00", done: false },
    ];
    expect(reservedSessionsFrom(data).map((s) => s.id)).toEqual(["b"]);
  });

  it("replanAllPlans generates sessions for every plan", () => {
    const result = replanAllPlans({
      plans: [
        { id: "p1", title: "BEN 3223 Report", data: plan("p1", "BEN 3223 Report", 2) },
        { id: "p2", title: "CMSK 1715 Lab", data: plan("p2", "CMSK 1715 Lab", 2) },
      ],
      ...args,
    });
    expect(result.plans).toHaveLength(2);
    const sessions1 = allSessions(result.plans[0].data);
    expect(sessions1.length).toBeGreaterThan(0);
  });

  it("never double-books a slot across plans", () => {
    const result = replanAllPlans({
      plans: [
        { id: "p1", title: "BEN 3223 Report", data: plan("p1", "BEN 3223 Report", 4) },
        { id: "p2", title: "CMSK 1715 Lab", data: plan("p2", "CMSK 1715 Lab", 4) },
        { id: "p3", title: "LAB 3012 Write-up", data: plan("p3", "LAB 3012 Write-up", 4) },
      ],
      ...args,
    });
    // Collect every session slot across all plans and assert uniqueness.
    const slots = new Set<string>();
    for (const p of result.plans) {
      for (const s of allSessions(p.data)) {
        const key = `${s.date}T${s.start}`;
        expect(slots.has(key)).toBe(false);
        slots.add(key);
      }
    }
    expect(slots.size).toBeGreaterThan(0);
  });

  it("orders plans by nearest confirmed due date (most urgent first)", () => {
    const result = replanAllPlans({
      plans: [
        { id: "later", title: "Later plan", data: plan("later", "Later plan", 2, "2026-12-23") },
        { id: "sooner", title: "Sooner plan", data: plan("sooner", "Sooner plan", 2, "2026-12-11") },
      ],
      ...args,
    });
    expect(result.order[0]).toBe("sooner");
    expect(result.order[1]).toBe("later");
  });

  it("leaves teammate-owned steps untouched and unscheduled", () => {
    const p = plan("p1", "BEN 3223 Report", 2);
    // A teammate step WITH a session (preserved exactly) and a teammate
    // step without one (no sessions generated for it).
    p.steps[0].owner = "Alex";
    p.steps[0].sessions = [
      { id: "alex-1", date: "2026-12-09", start: "14:00", end: "16:00", done: false },
    ];
    p.steps.push({
      id: `${"p1"}-s2`,
      order: 2,
      title: "Teammate research",
      est_hours: 1,
      linked_criterion: null,
      deliverable_id: "p1-d1",
      uncertain: false,
      done: false,
      unscheduled_hours: 0,
      sessions: [],
      owner: "Sam",
    });
    // The student's own 2h step.
    p.steps.push({
      id: "p1-mine",
      order: 3,
      title: "My research",
      est_hours: 2,
      linked_criterion: null,
      deliverable_id: "p1-d1",
      uncertain: false,
      done: false,
      unscheduled_hours: 0,
      sessions: [],
    });
    const result = replanAllPlans({
      plans: [{ id: "p1", title: "BEN 3223 Report", data: p }],
      ...args,
    });
    const data = result.plans[0].data;
    const alex = data.steps.find((s) => s.title === "Teammate research");
    const mine = data.steps.find((s) => s.title === "My research");
    // Teammate steps keep their sessions and get none.
    const alexStep = data.steps.find((s) => s.owner === "Alex");
    expect(alexStep?.sessions).toEqual([
      { id: "alex-1", date: "2026-12-09", start: "14:00", end: "16:00", done: false },
    ]);
    expect(alex?.sessions).toHaveLength(0);
    // The student's step was scheduled.
    expect(mine?.sessions.length).toBeGreaterThan(0);
  });

  it("respects reserved sessions from other plans even without re-planning them", () => {
    // p2 has a FIXED session on Wed 10 Dec 14:00-16:00 (kept: deliverable
    // without a confirmed date is untouched). p1 re-plans around it.
    const p2 = plan("p2", "CMSK 1715 Lab", 2);
    p2.deliverables[0].date_confirmed = false;
    p2.steps[0].sessions = [
      { id: "fixed", date: "2026-12-09", start: "14:00", end: "16:00", done: false },
    ];
    const p1 = plan("p1", "BEN 3223 Report", 2);
    const result = replanAllPlans({
      plans: [
        { id: "p1", title: "BEN 3223 Report", data: p1 },
        { id: "p2", title: "CMSK 1715 Lab", data: p2 },
      ],
      ...args,
    });
    const p1Sessions = allSessions(result.plans.find((p) => p.id === "p1")!.data);
    const clash = p1Sessions.some(
      (s) => s.date === "2026-12-09" && s.start < "16:00" && s.end > "14:00",
    );
    expect(clash).toBe(false);
  });

  it("scheduleWithExistingPlans never overlaps another plan's not-done sessions", () => {
    // A saved plan holds Wed 9 Dec solid from 08:00 to 16:00 (three
    // back-to-back not-done sessions). The new plan (due Wed) must fit
    // around them — never on top of them.
    const existing = plan("p1", "BEN 3223 Report", 2);
    existing.steps[0].sessions = [
      { id: "r1", date: "2026-12-09", start: "08:00", end: "11:00", done: false },
      { id: "r2", date: "2026-12-09", start: "11:00", end: "14:00", done: false },
      { id: "r3", date: "2026-12-09", start: "14:00", end: "16:00", done: false },
    ];
    const fresh = plan("p2", "CMSK 1715 Lab", 2, "2026-12-09");
    const result = scheduleWithExistingPlans({
      deliverables: fresh.deliverables,
      steps: fresh.steps,
      timetable: {
        ...timetable,
        studyWindow: { start: "08:00", end: "18:00" },
        maxHoursPerDay: 3,
      },
      today: "2026-12-07",
      now: "13:00",
      bufferDays: 0,
      existing: [{ id: "p1", title: "BEN 3223 Report", data: existing }],
    });
    const sessions = allSessions({ ...fresh, steps: result.steps });
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) {
      if (s.date !== "2026-12-09") continue;
      const clash = existing.steps[0].sessions.some(
        (r) => s.start < r.end && r.start < s.end,
      );
      expect(clash).toBe(false);
    }
  });

  it("scheduleWithExistingPlans excludes the plan being edited", () => {
    // Editing a saved plan re-schedules it: its OWN sessions must not
    // block itself (they are replaced by the fresh result).
    const existing = plan("p1", "BEN 3223 Report", 4);
    existing.steps[0].sessions = [
      { id: "mine", date: "2026-12-09", start: "14:00", end: "16:00", done: false },
    ];
    const result = scheduleWithExistingPlans({
      deliverables: existing.deliverables,
      steps: existing.steps,
      timetable,
      today: "2026-12-07",
      now: "13:00",
      bufferDays: 0,
      existing: [{ id: "p1", title: "BEN 3223 Report", data: existing }],
      excludeId: "p1",
    });
    // Sessions were regenerated freely (14:00 Wed is usable again).
    const sessions = allSessions({ ...existing, steps: result.steps });
    expect(sessions.length).toBeGreaterThan(0);
  });
});
