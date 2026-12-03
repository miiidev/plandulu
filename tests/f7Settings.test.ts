import { describe, expect, it } from "vitest";
import { layoutDay } from "../src/lib/schedule/layout";
import { effectiveTimetable, freeBlocksForDay } from "../src/lib/schedule/freeTime";
import { timetableSchema } from "../src/lib/schedule/types";
import type { Piece, TimetableData } from "../src/lib/schedule/types";
import { timetable } from "./helpers";

// ---------------------------------------------------------------------------
// Backward compatibility of the F7 fields (old stored rows / old backups)
// ---------------------------------------------------------------------------

describe("F7 schema defaults", () => {
  it("defaults breakMinutes to 0 and preferredTime to null on old rows", () => {
    // A row stored before F7: the new fields are simply missing.
    const old = {
      version: 1,
      skipped: false,
      studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4,
      classes: [],
      daysOff: [],
      busy: [],
    };
    const parsed = timetableSchema.parse(old);
    expect(parsed.breakMinutes).toBe(0);
    expect(parsed.preferredTime).toBeNull();
  });

  it("rejects break minutes outside 0/10/15/30", () => {
    // Raw objects: TypeScript itself already rejects 20/5 in typed literals.
    expect(() =>
      timetableSchema.parse({ ...timetable(), breakMinutes: 20 }),
    ).toThrow();
    expect(() =>
      timetableSchema.parse({ ...timetable(), breakMinutes: 5 }),
    ).toThrow();
  });

  it("accepts each allowed break length", () => {
    for (const value of [0, 10, 15, 30]) {
      const parsed = timetableSchema.parse({ ...timetable(), breakMinutes: value });
      expect(parsed.breakMinutes).toBe(value);
    }
  });
});

// ---------------------------------------------------------------------------
// layoutDay with breaks
// ---------------------------------------------------------------------------

const piece = (stepId: string, hours: number): Piece => ({
  stepId,
  deliverableId: "d1",
  dueDate: "2026-12-10",
  stepOrder: 1,
  hours,
});

const block = (start: number, end: number) => ({ start, end });

function startsOf(result: ReturnType<typeof layoutDay>): string[] {
  return result.sessions.map((s) => s.start);
}

describe("layoutDay breaks (F7)", () => {
  it("places sessions back-to-back when breakMinutes is 0", () => {
    const result = layoutDay("2026-12-10", [piece("s1", 4)], [block(480, 720)]);
    expect(startsOf(result)).toEqual(["08:00", "10:00"]);
  });

  it("advances the cursor by the break before the next session", () => {
    const result = layoutDay("2026-12-10", [piece("s1", 4)], [block(480, 720)], new Map(), 15);
    expect(startsOf(result)).toEqual(["08:00", "10:15"]);
  });

  it("drops the break when it would cross the block edge", () => {
    // Block 08:00–10:15 fits one 2 h session; the 15-min break would cross
    // the edge, so the second session starts in the NEXT block, fresh
    // (block start 10:20 snaps up to the grid -> 10:30).
    const result = layoutDay(
      "2026-12-10",
      [piece("s1", 4)],
      [block(480, 615), block(620, 800)],
      new Map(),
      15,
    );
    expect(result.sessions.map((s) => s.start)).toEqual(["08:00", "10:30"]);
    expect(result.sessions.map((s) => s.end)).toEqual(["10:00", "12:30"]);
  });

  it("applies breaks between sessions of different pieces", () => {
    const result = layoutDay(
      "2026-12-10",
      [piece("s1", 2), piece("s2", 2)],
      [block(480, 800)],
      new Map(),
      30,
    );
    // s1: 08:00–10:00, break to 10:30; s2: 10:30–12:30, break to 13:00.
    expect(startsOf(result)).toEqual(["08:00", "10:30"]);
    expect([...result.sessionsByStep.keys()]).toEqual(["s1", "s2"]);
  });

  it("reduces total placed minutes (leftover grows) with breaks", () => {
    // 08:00–12:00 = 240 min. With a 30-min break: s1 08:00–10:00, then
    // break to 10:30 leaves only 90 min -> s2 10:30–12:00; 30 min leftover.
    const result = layoutDay("2026-12-10", [piece("s1", 4)], [block(480, 720)], new Map(), 30);
    expect(result.sessions.map((s) => s.start)).toEqual(["08:00", "10:30"]);
    expect(result.leftoverByStep.get("s1")).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// freeBlocksForDay ordering (preferred time)
// ---------------------------------------------------------------------------

describe("freeBlocksForDay preferred time (F7)", () => {
  const etFor = (t: TimetableData) => effectiveTimetable(t);

  it("returns chronological (morning-first) blocks by default", () => {
    const blocks = freeBlocksForDay(
      etFor(timetable({ classes: [{ id: "c1", day: 3, start: "12:00", end: "13:00", name: "L" }] })),
      "2026-12-10", // a Thursday
    );
    expect(blocks.map((b) => b.start)).toEqual([480, 780]);
  });

  it("returns evening-first blocks when preferredTime is evening", () => {
    const blocks = freeBlocksForDay(
      etFor(
        timetable({
          preferredTime: "evening",
          classes: [{ id: "c1", day: 3, start: "12:00", end: "13:00", name: "L" }],
        }),
      ),
      "2026-12-10",
    );
    expect(blocks.map((b) => b.start)).toEqual([780, 480]);
  });

  it("morning preference keeps the chronological order", () => {
    const blocks = freeBlocksForDay(
      etFor(
        timetable({
          preferredTime: "morning",
          classes: [{ id: "c1", day: 3, start: "12:00", end: "13:00", name: "L" }],
        }),
      ),
      "2026-12-10",
    );
    expect(blocks.map((b) => b.start)).toEqual([480, 780]);
  });

  it("carries breakMinutes and preferredTime through effectiveTimetable", () => {
    const et = etFor(timetable({ breakMinutes: 15, preferredTime: "evening" }));
    expect(et.breakMinutes).toBe(15);
    expect(et.preferredTime).toBe("evening");
  });

  it("defaults a skipped timetable's F7 fields", () => {
    const et = etFor(timetable({ skipped: true, breakMinutes: 30, preferredTime: "morning" }));
    expect(et.breakMinutes).toBe(30);
    expect(et.preferredTime).toBe("morning");
  });
});
