import { describe, expect, it } from "vitest";
import {
  icsStartDate,
  parseIcsClasses,
} from "@/lib/calendar/parseIcs";
import { MALAYSIA_HOLIDAYS, mergeHolidayDaysOff } from "@/lib/holidays/malaysia";
import type { YMD } from "@/lib/schedule/types";

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "SUMMARY:CMSK 1715 Lecture",
  "DTSTART;TZID=Asia/Kuala_Lumpur:20261207T090000",
  "DTEND;TZID=Asia/Kuala_Lumpur:20261207T110000",
  "RRULE:FREQ=WEEKLY",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:BEN 3223 Tutorial",
  "DTSTART;TZID=Asia/Kuala_Lumpur:20261208T140000",
  "DTEND;TZID=Asia/Kuala_Lumpur:20261208T160000",
  "RRULE:FREQ=WEEKLY;BYDAY=TU,TH",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:UTC class",
  "DTSTART:20261209T060000Z",
  "DTEND:20261209T080000Z",
  "RRULE:FREQ=WEEKLY",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:One-off meeting",
  "DTSTART;TZID=Asia/Kuala_Lumpur:20261210T150000",
  "DTEND;TZID=Asia/Kuala_Lumpur:20261210T160000",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcsClasses", () => {
  it("extracts weekly recurring events as class candidates", () => {
    const classes = parseIcsClasses(ICS);
    // The one-off meeting (no RRULE) is skipped.
    expect(classes).toHaveLength(4); // 1 + 2 (TU,TH) + 1
    expect(classes[0]).toEqual({
      name: "CMSK 1715 Lecture",
      day: 0, // 2026-12-07 is a Monday
      start: "09:00",
      end: "11:00",
    });
  });

  it("expands BYDAY into one class per weekday", () => {
    const classes = parseIcsClasses(ICS);
    const tutorial = classes.filter((c) => c.name === "BEN 3223 Tutorial");
    expect(tutorial.map((c) => c.day)).toEqual([1, 3]); // Tue, Thu
    expect(tutorial[0]).toMatchObject({ start: "14:00", end: "16:00" });
  });

  it("converts UTC times to Asia/Kuala_Lumpur (UTC+8)", () => {
    const classes = parseIcsClasses(ICS);
    const utc = classes.find((c) => c.name === "UTC class");
    // 06:00 UTC = 14:00 MYT.
    expect(utc).toMatchObject({ day: 2, start: "14:00", end: "16:00" });
  });

  it("skips events without an RRULE", () => {
    const classes = parseIcsClasses(ICS);
    expect(classes.some((c) => c.name === "One-off meeting")).toBe(false);
  });

  it("handles folded lines and CRLF", () => {
    const folded = ICS.replace(
      "SUMMARY:CMSK 1715 Lecture",
      "SUMMARY:CMSK 1715\r\n  Lecture",
    );
    const classes = parseIcsClasses(folded);
    expect(classes[0].name).toBe("CMSK 1715 Lecture");
  });

  it("returns [] for files without recurring events", () => {
    expect(parseIcsClasses("BEGIN:VCALENDAR\nEND:VCALENDAR")).toEqual([]);
  });
});

describe("icsStartDate", () => {
  it("extracts the calendar date", () => {
    expect(icsStartDate("20261210T140000")).toBe("2026-12-10");
    expect(icsStartDate("garbage")).toBeNull();
  });
});

describe("Malaysian holidays", () => {
  it("merges holidays into days off without duplicates", () => {
    const merged = mergeHolidayDaysOff(["2026-08-31", "2026-12-11"]);
    expect(merged).toContain("2026-08-31");
    expect(merged).toContain("2026-12-25");
    expect(merged).toContain("2026-12-11");
    const unique = new Set(merged);
    expect(merged.length).toBe(unique.size);
    expect(merged).toEqual([...merged].sort());
  });

  it("curates at least the 2026 federal fixed-date holidays", () => {
    const dates = MALAYSIA_HOLIDAYS.map((h) => h.date);
    expect(dates).toContain("2026-08-31"); // Merdeka
    expect(dates).toContain("2026-09-16"); // Malaysia Day
    expect(dates).toContain("2026-12-25"); // Christmas
    expect(dates).toContain("2027-01-01"); // New Year
  });

  it("accepts YMD days off", () => {
    const merged = mergeHolidayDaysOff(["2026-12-11"] as YMD[]);
    expect(merged).toContain("2026-08-31");
    expect(merged).toContain("2026-12-11");
    expect(merged[0]).toBe("2026-01-01");
  });
});
