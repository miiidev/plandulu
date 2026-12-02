import { describe, expect, it } from "vitest";
import { moveSession } from "@/lib/schedule/move";
import { schedule } from "@/lib/schedule/schedule";
import { baseInput, deliverable, sessionsOf, step, times, timetable } from "./helpers";
import type { ScheduleInput, ScheduleResult, Session } from "@/lib/schedule/types";

// Build a scheduled plan, then try to move one of its sessions.
function scheduled(input: ScheduleInput): ScheduleResult {
  return schedule(input);
}

describe("moveSession", () => {
  it("moves a session to the next free slot after its current end (Example A)", () => {
    const input = baseInput({
      deliverables: [deliverable("d1", "2026-12-07")],
      steps: [step("s1", 1, 3, "d1"), step("s2", 2, 4, "d1"), step("s3", 3, 2, "d1")],
    });
    const result = scheduled(input);
    const fridaySession = sessionsOf(result, "s1").find(
      (s) => s.date === "2026-12-04",
    )!;

    const moved = moveSession({
      stepId: "s1",
      session: fridaySession,
      steps: result.steps,
      deliverables: input.deliverables,
      timetable: input.timetable,
      today: input.today,
      now: input.now,
      bufferDays: input.bufferDays,
    });

    expect(moved).toEqual({
      session: {
        ...fridaySession,
        date: "2026-12-04",
        start: "09:00",
        end: "10:00",
      },
    });
  });

  it("skips a class when moving (Example C)", () => {
    const input = baseInput({
      now: "12:00",
      timetable: timetable({
        classes: [{ id: "c1", day: 3, start: "14:00", end: "16:00", name: "Lecture" }],
      }),
      deliverables: [deliverable("d1", "2026-12-04")],
      steps: [step("s1", 1, 4, "d1")],
    });
    const result = scheduled(input);
    const first = sessionsOf(result, "s1")[0]; // 12:00–14:00

    const moved = moveSession({
      stepId: "s1",
      session: first,
      steps: result.steps,
      deliverables: input.deliverables,
      timetable: input.timetable,
      today: input.today,
      now: input.now,
      bufferDays: input.bufferDays,
    });

    expect(moved).toEqual({
      session: { ...first, date: "2026-12-03", start: "18:00", end: "20:00" },
    });
  });

  it("skips to the next day when the current day has no room", () => {
    // The rest of today is busy, so the session must land on tomorrow
    // (within the last working day of its deliverable).
    const input = baseInput({
      deliverables: [deliverable("d1", "2026-12-05")],
      timetable: timetable({
        busy: [{ id: "b1", date: "2026-12-03", start: "12:00", end: "22:00", note: "" }],
      }),
      steps: [
        step("s1", 1, 2, "d1", {
          sessions: [{ id: "s1-1", date: "2026-12-03", start: "10:00", end: "12:00", done: false }],
        }),
      ],
    });
    const moved = moveSession({
      stepId: "s1",
      session: input.steps[0].sessions[0],
      steps: input.steps,
      deliverables: input.deliverables,
      timetable: input.timetable,
      today: input.today,
      now: input.now,
      bufferDays: input.bufferDays,
    });

    expect(moved).toEqual({
      session: {
        id: "s1-1",
        date: "2026-12-04",
        start: "08:00",
        end: "10:00",
        done: false,
      },
    });
  });

  it("reports no free time when the deadline leaves no room", () => {
    // Due today, the rest of today is busy: nothing after the current end.
    const input = baseInput({
      deliverables: [deliverable("d1", "2026-12-03")],
      timetable: timetable({
        busy: [{ id: "b1", date: "2026-12-03", start: "12:00", end: "22:00", note: "" }],
      }),
      steps: [step("s1", 1, 2, "d1")],
    });
    const result = scheduled(input);
    const only = sessionsOf(result, "s1")[0]; // 10:00–12:00 today

    const moved = moveSession({
      stepId: "s1",
      session: only,
      steps: result.steps,
      deliverables: input.deliverables,
      timetable: input.timetable,
      today: input.today,
      now: input.now,
      bufferDays: input.bufferDays,
    });

    expect(moved).toEqual({ error: "no-free-time" });
  });

  it("reports no free time when no confirmed deliverable exists", () => {
    const aSession: Session = {
      id: "s1-1",
      date: "2026-12-03",
      start: "10:00",
      end: "12:00",
      done: false,
    };
    const moved = moveSession({
      stepId: "s1",
      session: aSession,
      steps: [step("s1", 1, 2, null, { sessions: [aSession] })],
      deliverables: [deliverable("d1", "2026-12-05", false)],
      timetable: timetable(),
      today: "2026-12-03",
      now: "10:00",
    });
    expect(moved).toEqual({ error: "no-free-time" });
  });

  it("does not overlap other sessions when moving", () => {
    // Two steps each 1h today; the first lands 10:00–11:00, the second
    // 11:00–12:00. Moving the second must go after 12:00.
    const input = baseInput({
      deliverables: [deliverable("d1", "2026-12-03")],
      steps: [step("s1", 1, 1, "d1"), step("s2", 2, 1, "d1")],
    });
    const result = scheduled(input);
    expect(times(sessionsOf(result, "s1"))).toEqual(["2026-12-03 10:00-11:00"]);
    expect(times(sessionsOf(result, "s2"))).toEqual(["2026-12-03 11:00-12:00"]);

    const second = sessionsOf(result, "s2")[0];
    const moved = moveSession({
      stepId: "s2",
      session: second,
      steps: result.steps,
      deliverables: input.deliverables,
      timetable: input.timetable,
      today: input.today,
      now: input.now,
      bufferDays: input.bufferDays,
    });

    expect("session" in moved && moved.session.start).toBe("12:00");
    expect("session" in moved && moved.session.end).toBe("13:00");
  });
});
