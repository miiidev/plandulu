import { describe, expect, it } from "vitest";
import {
  escapeIcsText,
  foldLine,
  icsDateTime,
  icsFilename,
  icsStamp,
  planToIcs,
} from "../src/lib/calendar/ics";
import type { PlanData } from "../src/lib/schedule/types";

const plan = (steps: PlanData["steps"]): PlanData => ({
  version: 1,
  source: "ai",
  model: "test",
  deliverables: [
    {
      id: "d1",
      name: "Essay draft",
      due_date: "2026-12-18",
      due_time: "23:59",
      due_date_assumed: false,
      date_confirmed: true,
      weight_percent: 60,
    },
  ],
  rubric: [],
  format_requirements: { word_count: null, citation_style: null, other: null },
  warnings: [],
  steps,
  settings: { bufferDays: 1 },
});

const step = (
  id: string,
  order: number,
  title: string,
  sessions: Array<{ id: string; date: string; start: string; end: string; done: boolean }>,
): PlanData["steps"][number] => ({
  id,
  order,
  title,
  est_hours: 2,
  linked_criterion: null,
  deliverable_id: "d1",
  uncertain: false,
  done: false,
  sessions,
  unscheduled_hours: 0,
});

const session = (
  id: string,
  date: string,
  start: string,
  end: string,
  done = false,
) => ({ id, date, start, end, done });

describe("escapeIcsText", () => {
  it("escapes backslashes, semicolons, commas and newlines", () => {
    expect(escapeIcsText("a\\b;c,d")).toBe("a\\\\b\\;c\\,d");
    expect(escapeIcsText("line1\nline2")).toBe("line1\\nline2");
    expect(escapeIcsText("win\r\nline")).toBe("win\\nline");
    expect(escapeIcsText("plain")).toBe("plain");
  });
});

describe("foldLine", () => {
  it("does not fold a short line", () => {
    expect(foldLine("SHORT:ok")).toBe("SHORT:ok");
  });

  it("folds a long line at 75 octets with CRLF + space", () => {
    const line = "SUMMARY:" + "x".repeat(200);
    const folded = foldLine(line);
    const first = folded.split("\r\n ")[0];
    expect(first.length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n ")).toHaveLength(3);
  });

  it("counts multi-byte characters as multiple octets", () => {
    // Each "é" is 2 octets: 37 of them + "SUMMARY:" (8) = 82 octets -> folds.
    const line = "SUMMARY:" + "é".repeat(37);
    expect(foldLine(line)).toContain("\r\n ");
  });

  it("never splits a surrogate pair (emoji)", () => {
    // Each emoji is 4 octets. Folds must keep emoji intact.
    const line = "SUMMARY:" + "📚".repeat(40);
    const folded = foldLine(line);
    for (const part of folded.split("\r\n ")) {
      // Every emoji survives whole: count matches remainder math.
      expect(part.length % 1).toBe(0);
      expect(part).toMatch(/^(SUMMARY:|📚)+$/);
    }
  });

  it("produces lines each at most 75 octets when re-encoded", () => {
    const line = "DESCRIPTION:" + "字体测试".repeat(50);
    for (const part of foldLine(line).split("\r\n ")) {
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    }
  });
});

describe("icsDateTime / icsStamp", () => {
  it("formats a local date-time", () => {
    expect(icsDateTime("2026-12-18", "14:00")).toBe("20261218T140000");
    expect(icsDateTime("2026-12-18", "09:05")).toBe("20261218T090500");
  });

  it("formats a UTC stamp from an ISO string", () => {
    expect(icsStamp("2026-12-03T04:56:07.123Z")).toBe("20261203T045607Z");
  });
});

describe("planToIcs", () => {
  const single = plan([
    step("s1", 1, "Read the brief", [session("s1-1", "2026-12-15", "08:00", "10:00")]),
  ]);

  it("wraps output in a VCALENDAR with CRLF endings and final CRLF", () => {
    const ics = planToIcs(single, "plan-1");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.includes("VERSION:2.0\r\n")).toBe(true);
    expect(ics.includes("PRODID:-//PlanDulu//Assignment Divider//EN\r\n")).toBe(true);
  });

  it("emits one VEVENT per not-done session with TZID, UID, SUMMARY", () => {
    const ics = planToIcs(single, "plan-1");
    expect(ics.includes("BEGIN:VEVENT\r\n")).toBe(true);
    expect(ics.includes("UID:plan-1-s1-1@plandulu\r\n")).toBe(true);
    expect(
      ics.includes("DTSTART;TZID=Asia/Kuala_Lumpur:20261215T080000\r\n"),
    ).toBe(true);
    expect(
      ics.includes("DTEND;TZID=Asia/Kuala_Lumpur:20261215T100000\r\n"),
    ).toBe(true);
    expect(ics.includes("SUMMARY:Read the brief\r\n")).toBe(true);
  });

  it("excludes done sessions", () => {
    const ics = planToIcs(
      plan([
        step("s1", 1, "Read", [
          session("s1-1", "2026-12-15", "08:00", "09:00", true),
          session("s1-2", "2026-12-16", "08:00", "09:00"),
        ]),
      ]),
      "plan-1",
    );
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics.includes("UID:plan-1-s1-2@plandulu")).toBe(true);
    expect(ics.includes("UID:plan-1-s1-1@plandulu")).toBe(false);
  });

  it("writes DTSTAMP from the injected stamp", () => {
    const ics = planToIcs(single, "plan-1", { stamp: "20261203T045607Z" });
    expect(ics.includes("DTSTAMP:20261203T045607Z\r\n")).toBe(true);
  });

  it("joins deliverable name and plan title in DESCRIPTION", () => {
    const ics = planToIcs(single, "plan-1", { planTitle: "Marketing essay" });
    expect(ics.includes("DESCRIPTION:Essay draft — Marketing essay\r\n")).toBe(true);
  });

  it("uses only the plan title when the step has no deliverable", () => {
    const p = plan([
      {
        ...step("s1", 1, "Read", [session("s1-1", "2026-12-15", "08:00", "09:00")]),
        deliverable_id: null,
      },
    ]);
    const ics = planToIcs(p, "plan-1", { planTitle: "Marketing essay" });
    expect(ics.includes("DESCRIPTION:Marketing essay\r\n")).toBe(true);
  });

  it("escapes and folds long titles inside SUMMARY", () => {
    const p = plan([
      step("s1", 1, "Research; sources, drafts " + "y".repeat(150), [
        session("s1-1", "2026-12-15", "08:00", "09:00"),
      ]),
    ]);
    const ics = planToIcs(p, "plan-1");
    expect(ics.includes("SUMMARY:Research\\; sources\\, drafts")).toBe(true);
    for (const line of ics.split("\r\n").filter((l) => l.length > 0)) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("escapes newlines in titles as literal \\n", () => {
    const p = plan([
      step("s1", 1, "Line one\nLine two", [
        session("s1-1", "2026-12-15", "08:00", "09:00"),
      ]),
    ]);
    const ics = planToIcs(p, "plan-1");
    expect(ics.includes("SUMMARY:Line one\\nLine two\r\n")).toBe(true);
  });

  it("returns a valid empty calendar when there are no sessions", () => {
    const ics = planToIcs(plan([]), "plan-1");
    expect(ics.match(/BEGIN:VEVENT/g)).toBeNull();
    expect(ics).toContain("END:VCALENDAR");
  });

  it("emits the inline VTIMEZONE with the fixed +08:00 offset", () => {
    const ics = planToIcs(single, "plan-1");
    expect(ics).toContain("BEGIN:VTIMEZONE");
    expect(ics).toContain("TZID:Asia/Kuala_Lumpur");
    expect(ics).toContain("TZOFFSETFROM:+0800");
    expect(ics).toContain("TZOFFSETTO:+0800");
    expect(ics).toContain("END:VTIMEZONE");
  });
});

describe("icsFilename", () => {
  it("slugs the plan title", () => {
    expect(icsFilename("Marketing Essay 1")).toBe("plandulu-marketing-essay-1.ics");
    expect(icsFilename("  Weird///Title!! ")).toBe("plandulu-weird-title.ics");
  });

  it("falls back to 'plan' when nothing usable remains", () => {
    expect(icsFilename("!!!")).toBe("plandulu-plan.ics");
    expect(icsFilename("")).toBe("plandulu-plan.ics");
  });

  it("caps the slug length", () => {
    const name = icsFilename("x".repeat(100));
    expect(name.length).toBeLessThanOrEqual("plandulu-".length + 50 + ".ics".length);
  });
});
