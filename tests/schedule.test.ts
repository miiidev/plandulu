import { describe, expect, it } from "vitest";
import { schedule } from "@/lib/schedule/schedule";
import { baseInput, deliverable, sessionsOf, step, times, timetable } from "./helpers";
import type { ScheduleResult } from "@/lib/schedule/types";

function unscheduledOf(result: ScheduleResult, stepId: string): number {
  return result.steps.find((s) => s.id === stepId)!.unscheduled_hours;
}

// ---------------------------------------------------------------------------
// Example A (normal): Report due Mon 2026-12-07, steps 3h/4h/2h.
// Expected allocation: Sun 2h s2 + 2h s3; Sat 2h s1 + 2h s2; Fri 1h s1.
// Expected layout: Fri s1 08:00–09:00; Sat s1 08:00–10:00 then s2 10:00–12:00;
// Sun s2 08:00–10:00 then s3 10:00–12:00. No overload.
// ---------------------------------------------------------------------------

describe("Example A: normal schedule", () => {
  const result = schedule(
    baseInput({
      deliverables: [deliverable("d1", "2026-12-07")],
      steps: [step("s1", 1, 3, "d1"), step("s2", 2, 4, "d1"), step("s3", 3, 2, "d1")],
    }),
  );

  it("lays out exactly the expected sessions", () => {
    expect(times(sessionsOf(result, "s1"))).toEqual([
      "2026-12-04 08:00-09:00",
      "2026-12-05 08:00-10:00",
    ]);
    expect(times(sessionsOf(result, "s2"))).toEqual([
      "2026-12-05 10:00-12:00",
      "2026-12-06 08:00-10:00",
    ]);
    expect(times(sessionsOf(result, "s3"))).toEqual(["2026-12-06 10:00-12:00"]);
  });

  it("has no overload, no needsDate, nothing unscheduled", () => {
    expect(result.overload).toEqual([]);
    expect(result.needsDate).toEqual([]);
    expect(unscheduledOf(result, "s1")).toBe(0);
    expect(unscheduledOf(result, "s2")).toBe(0);
    expect(unscheduledOf(result, "s3")).toBe(0);
  });

  it("never schedules on today when later days have room", () => {
    for (const s of result.steps) {
      for (const session of s.sessions) {
        expect(session.date > "2026-12-03").toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Example B (overload): due Fri 2026-12-04, 20h of steps, max 4 h/day.
// The last working day is today: 4h scheduled (the last steps in order),
// hoursShort = 16, the first steps have unscheduled_hours > 0.
// ---------------------------------------------------------------------------

describe("Example B: overload", () => {
  const result = schedule(
    baseInput({
      deliverables: [deliverable("d1", "2026-12-04")],
      steps: [
        step("s1", 1, 4, "d1"),
        step("s2", 2, 4, "d1"),
        step("s3", 3, 4, "d1"),
        step("s4", 4, 4, "d1"),
        step("s5", 5, 4, "d1"),
      ],
    }),
  );

  it("schedules only 4 hours: the last steps in order", () => {
    expect(times(sessionsOf(result, "s5"))).toEqual([
      "2026-12-03 10:00-12:00",
      "2026-12-03 12:00-14:00",
    ]);
    expect(sessionsOf(result, "s1")).toHaveLength(0);
    expect(sessionsOf(result, "s4")).toHaveLength(0);
  });

  it("reports 16 hours short and unscheduled hours on the first steps", () => {
    expect(result.overload).toEqual([{ deliverableId: "d1", hoursShort: 16 }]);
    expect(unscheduledOf(result, "s1")).toBe(4);
    expect(unscheduledOf(result, "s4")).toBe(4);
    expect(unscheduledOf(result, "s5")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Example C (class blocks time): class Thu 14:00–16:00 today; the session
// continues in the next free block and never overlaps the class.
// ---------------------------------------------------------------------------

describe("Example C: class blocks time", () => {
  const result = schedule(
    baseInput({
      now: "12:00",
      timetable: timetable({
        classes: [{ id: "c1", day: 3, start: "14:00", end: "16:00", name: "Lecture" }],
      }),
      deliverables: [deliverable("d1", "2026-12-04")],
      steps: [step("s1", 1, 4, "d1")],
    }),
  );

  it("splits the day around the class", () => {
    expect(times(sessionsOf(result, "s1"))).toEqual([
      "2026-12-03 12:00-14:00",
      "2026-12-03 16:00-18:00",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Example D: two deliverables share capacity; a step longer than 2 hours
// splits into multiple sessions; an unconfirmed deliverable lands in
// needsDate; a null-deliverable step uses the nearest confirmed due date.
// ---------------------------------------------------------------------------

describe("Example D: shared capacity, splits, needsDate, null deliverable", () => {
  const result = schedule(
    baseInput({
      deliverables: [deliverable("d1", "2026-12-05"), deliverable("d2", "2026-12-08", false)],
      steps: [
        step("a1", 1, 6, "d1"),
        step("b1", 2, 3, "d2"),
        step("c1", 3, 5, null),
      ],
    }),
  );

  it("lists the unconfirmed deliverable in needsDate and leaves its steps untouched", () => {
    expect(result.needsDate).toEqual(["d2"]);
    expect(sessionsOf(result, "b1")).toHaveLength(0);
    expect(unscheduledOf(result, "b1")).toBe(0);
  });

  it("schedules the null-deliverable step against the nearest confirmed due date", () => {
    // c1 (5h) is processed before a1 (higher order): Fri 4h + Thu 1h.
    expect(times(sessionsOf(result, "c1"))).toEqual([
      "2026-12-03 13:00-14:00",
      "2026-12-04 08:00-10:00",
      "2026-12-04 10:00-12:00",
    ]);
  });

  it("splits a 6h step into 2h sessions and shares capacity between days", () => {
    expect(times(sessionsOf(result, "a1"))).toEqual([
      "2026-12-03 10:00-12:00",
      "2026-12-03 12:00-13:00",
    ]);
    expect(unscheduledOf(result, "a1")).toBe(3); // only 8h fit before Fri 12-05
    expect(result.overload).toEqual([{ deliverableId: "d1", hoursShort: 3 }]);
  });

  it("never exceeds the daily maximum across all steps", () => {
    const hoursPerDay = new Map<string, number>();
    for (const s of result.steps) {
      for (const session of s.sessions) {
        const [sh, sm] = session.start.split(":").map(Number);
        const [eh, em] = session.end.split(":").map(Number);
        const hours = (eh * 60 + em - (sh * 60 + sm)) / 60;
        hoursPerDay.set(session.date, (hoursPerDay.get(session.date) ?? 0) + hours);
      }
    }
    for (const [date, hours] of hoursPerDay) {
      expect(hours).toBeLessThanOrEqual(4 + 1e-9);
      expect(date >= "2026-12-03").toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Skipped timetable: 3 h per weekday, 4 h per weekend day.
// ---------------------------------------------------------------------------

describe("timetable skipped", () => {
  it("uses 4h on the weekend before touching weekdays", () => {
    const result = schedule(
      baseInput({
        timetable: timetable({ skipped: true }),
        deliverables: [deliverable("d1", "2026-12-07")],
        steps: [step("s1", 1, 8, "d1")],
      }),
    );
    expect(times(sessionsOf(result, "s1"))).toEqual([
      "2026-12-05 08:00-10:00",
      "2026-12-05 10:00-12:00",
      "2026-12-06 08:00-10:00",
      "2026-12-06 10:00-12:00",
    ]);
  });

  it("caps weekdays at 3 hours when the weekend is not enough", () => {
    const result = schedule(
      baseInput({
        timetable: timetable({ skipped: true }),
        deliverables: [deliverable("d1", "2026-12-07")],
        steps: [step("s1", 1, 10, "d1")],
      }),
    );
    const friday = sessionsOf(result, "s1").filter((s) => s.date === "2026-12-04");
    const fridayHours = friday.reduce((sum, s) => {
      const [sh, sm] = s.start.split(":").map(Number);
      const [eh, em] = s.end.split(":").map(Number);
      return sum + (eh * 60 + em - (sh * 60 + sm)) / 60;
    }, 0);
    expect(fridayHours).toBe(2); // 10h - 4 (Sat) - 4 (Sun), Friday capped at 3
  });
});

// ---------------------------------------------------------------------------
// Today partly gone: nothing before `now`, rounded up to the next 15 min.
// ---------------------------------------------------------------------------

describe("today partly gone", () => {
  it("starts the first session at the next 15-minute mark after now", () => {
    const result = schedule(
      baseInput({
        now: "10:07",
        deliverables: [deliverable("d1", "2026-12-03")],
        steps: [step("s1", 1, 1, "d1")],
      }),
    );
    expect(times(sessionsOf(result, "s1"))).toEqual(["2026-12-03 10:15-11:15"]);
  });
});

// ---------------------------------------------------------------------------
// Re-plan: done sessions survive, not-done sessions are regenerated from now.
// ---------------------------------------------------------------------------

describe("re-plan keeps done sessions", () => {
  const result = schedule(
    baseInput({
      deliverables: [deliverable("d1", "2026-12-05")],
      steps: [
        step("s1", 1, 6, "d1", {
          sessions: [
            { id: "s1-1", date: "2026-12-03", start: "08:00", end: "10:00", done: true },
            { id: "s1-2", date: "2026-12-03", start: "13:00", end: "14:00", done: false },
          ],
        }),
      ],
    }),
  );

  it("keeps the done session and removes the not-done one", () => {
    const sessions = sessionsOf(result, "s1");
    expect(sessions).toHaveLength(3);
    expect(sessions[0]).toEqual({
      id: "s1-1",
      date: "2026-12-03",
      start: "08:00",
      end: "10:00",
      done: true,
    });
    expect(sessions.some((s) => s.id === "s1-2")).toBe(false);
    expect(sessions.slice(1).every((s) => !s.done)).toBe(true);
  });

  it("schedules only the remaining 4 hours after the done 2 hours", () => {
    const newSessions = sessionsOf(result, "s1").slice(1);
    expect(times(newSessions)).toEqual([
      "2026-12-04 08:00-10:00",
      "2026-12-04 10:00-12:00",
    ]);
    expect(unscheduledOf(result, "s1")).toBe(0);
  });

  it("generates session ids that never collide with kept sessions", () => {
    const ids = sessionsOf(result, "s1").map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---------------------------------------------------------------------------
// Finished steps are never moved.
// ---------------------------------------------------------------------------

describe("finished steps", () => {
  it("leaves a finished step's sessions alone", () => {
    const existing = [
      { id: "s1-1", date: "2026-12-03", start: "08:00", end: "10:00", done: false },
    ];
    const result = schedule(
      baseInput({
        deliverables: [deliverable("d1", "2026-12-05")],
        steps: [step("s1", 1, 4, "d1", { done: true, sessions: existing })],
      }),
    );
    expect(sessionsOf(result, "s1")).toEqual(existing);
    expect(unscheduledOf(result, "s1")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Steps with no confirmed deliverable at all stay unscheduled.
// ---------------------------------------------------------------------------

describe("no confirmed deliverables", () => {
  it("leaves every step unscheduled without overload entries", () => {
    const result = schedule(
      baseInput({
        deliverables: [deliverable("d1", "2026-12-05", false)],
        steps: [step("s1", 1, 3, "d1"), step("s2", 2, 2, null)],
      }),
    );
    expect(result.needsDate).toEqual(["d1"]);
    expect(sessionsOf(result, "s1")).toHaveLength(0); // untouched (needsDate)
    expect(sessionsOf(result, "s2")).toHaveLength(0);
    expect(unscheduledOf(result, "s2")).toBe(2);
    expect(result.overload).toEqual([]);
  });
});
