import { describe, expect, it } from "vitest";
import {
  classToEvent,
  eventToSlot,
  repeatClassToDays,
  weekStartOf,
} from "@/lib/timetableCalendar";
import type { Class } from "@/lib/schedule/types";

const cls = (day: number, start: string, end: string): Class => ({
  id: "c1",
  day: day as Class["day"],
  start,
  end,
  name: "CMSK 1715",
});

describe("weekStartOf", () => {
  it("returns the Monday of the week containing today", () => {
    // 2026-12-10 is a Thursday → Monday is 2026-12-07.
    expect(weekStartOf("2026-12-10")).toBe("2026-12-07");
    // 2026-12-07 is a Monday → itself.
    expect(weekStartOf("2026-12-07")).toBe("2026-12-07");
    // 2026-12-06 is a Sunday → Monday 2026-11-30.
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30");
  });
});

describe("classToEvent", () => {
  it("places a Monday class on the week's Monday at its times", () => {
    const ev = classToEvent(cls(0, "09:00", "11:00"), "2026-12-07");
    expect(ev.start).toEqual(new Date(2026, 11, 7, 9, 0));
    expect(ev.end).toEqual(new Date(2026, 11, 7, 11, 0));
    expect(ev.title).toBe("CMSK 1715");
    expect(ev.id).toBe("c1");
  });

  it("places a Wednesday class three days after the week start", () => {
    const ev = classToEvent(cls(2, "14:30", "16:00"), "2026-12-07");
    expect(ev.start).toEqual(new Date(2026, 11, 9, 14, 30));
    expect(ev.end).toEqual(new Date(2026, 11, 9, 16, 0));
  });

  it("wraps Sunday classes onto the week's Sunday", () => {
    const ev = classToEvent(cls(6, "10:00", "12:00"), "2026-12-07");
    expect(ev.start).toEqual(new Date(2026, 11, 13, 10, 0));
  });
});

describe("eventToSlot", () => {
  it("maps a drag result back to the weekly template", () => {
    // JS getDay: 2026-12-09 is a Wednesday (getDay 3).
    const slot = eventToSlot(new Date(2026, 11, 9, 14, 30), new Date(2026, 11, 9, 16, 0));
    expect(slot).toEqual({ day: 2, start: "14:30", end: "16:00" });
  });

  it("maps a Sunday drag back to day 6", () => {
    // JS getDay: 2026-12-13 is a Sunday (getDay 0).
    const slot = eventToSlot(new Date(2026, 11, 13, 10, 0), new Date(2026, 11, 13, 12, 0));
    expect(slot).toEqual({ day: 6, start: "10:00", end: "12:00" });
  });

  it("formats times with zero padding", () => {
    const slot = eventToSlot(new Date(2026, 11, 8, 8, 5), new Date(2026, 11, 8, 9, 30));
    expect(slot.start).toBe("08:05");
    expect(slot.end).toBe("09:30");
  });
});

describe("repeatClassToDays (grid-mode copy)", () => {
  const base = { name: "CMSK 1715", start: "09:00" as const, end: "11:00" as const };

  it("creates one copy per target day with the same name and times", () => {
    const copies = repeatClassToDays(base, [1, 3, 5], 1000);
    expect(copies).toHaveLength(3);
    expect(copies.map((c) => c.day)).toEqual([1, 3, 5]);
    for (const c of copies) {
      expect(c.name).toBe("CMSK 1715");
      expect(c.start).toBe("09:00");
      expect(c.end).toBe("11:00");
    }
  });

  it("gives every copy a unique id that includes its day", () => {
    const copies = repeatClassToDays(base, [0, 2, 4], 1000);
    const ids = copies.map((c) => c.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toContain("-0");
    expect(ids[1]).toContain("-2");
    expect(ids[2]).toContain("-4");
  });

  it("returns an empty list when no days are selected", () => {
    expect(repeatClassToDays(base, [], 1000)).toEqual([]);
  });

  it("different nowMs produces different ids (two repeats never collide)", () => {
    const a = repeatClassToDays(base, [2], 1000);
    const b = repeatClassToDays(base, [2], 2000);
    expect(a[0].id).not.toBe(b[0].id);
  });
});
