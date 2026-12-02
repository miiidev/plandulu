import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  formatHhmm,
  formatYMD,
  isValidHhmm,
  isValidYMD,
  weekday,
} from "@/lib/dates";

describe("formatYMD", () => {
  it("formats a date as 'Fri 18 Dec'", () => {
    expect(formatYMD("2026-12-18")).toBe("Fri 18 Dec");
  });

  it("formats other known weekdays", () => {
    // 1 Dec 2026 is a Tuesday (from the handover's worked examples).
    expect(formatYMD("2026-12-01")).toBe("Tue 1 Dec");
    expect(formatYMD("2026-12-05")).toBe("Sat 5 Dec");
  });

  it("rejects invalid dates", () => {
    expect(() => formatYMD("2026-13-40")).toThrow();
    expect(() => formatYMD("not-a-date")).toThrow();
  });
});

describe("formatHhmm", () => {
  it("formats 24-hour times with lowercase am/pm", () => {
    expect(formatHhmm("08:00")).toBe("8:00 am");
    expect(formatHhmm("14:00")).toBe("2:00 pm");
    expect(formatHhmm("00:30")).toBe("12:30 am");
    expect(formatHhmm("12:00")).toBe("12:00 pm");
    expect(formatHhmm("23:45")).toBe("11:45 pm");
  });

  it("rejects invalid times", () => {
    expect(() => formatHhmm("25:00")).toThrow();
    expect(() => formatHhmm("9am")).toThrow();
  });
});

describe("addDays / weekday / daysBetween", () => {
  it("adds and subtracts whole days", () => {
    expect(addDays("2026-12-18", -1)).toBe("2026-12-17");
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });

  it("uses Monday = 0 … Sunday = 6", () => {
    // From the handover: 1 Dec 2026 is Tuesday, 5 Dec is Saturday.
    expect(weekday("2026-12-01")).toBe(1);
    expect(weekday("2026-12-03")).toBe(3); // Thursday
    expect(weekday("2026-12-05")).toBe(5); // Saturday
    expect(weekday("2026-12-06")).toBe(6); // Sunday
  });

  it("counts whole calendar days between dates", () => {
    expect(daysBetween("2026-12-03", "2026-12-07")).toBe(4);
    expect(daysBetween("2026-12-07", "2026-12-03")).toBe(-4);
    expect(daysBetween("2026-12-03", "2026-12-03")).toBe(0);
  });
});

describe("isValidYMD / isValidHhmm", () => {
  it("accepts well-formed values", () => {
    expect(isValidYMD("2026-12-18")).toBe(true);
    expect(isValidHhmm("09:30")).toBe(true);
  });

  it("rejects malformed values", () => {
    expect(isValidYMD("18-12-2026")).toBe(false);
    expect(isValidYMD("2026-2-8")).toBe(false);
    expect(isValidYMD("2026-02-30")).toBe(false); // not a real calendar date
    expect(isValidHhmm("24:00")).toBe(false);
    expect(isValidHhmm("8:00")).toBe(false); // must be two digits
    expect(isValidHhmm("abc")).toBe(false);
  });
});
