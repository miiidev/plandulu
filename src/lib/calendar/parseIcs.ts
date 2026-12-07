// Minimal client-side RFC 5545 parser (W-F4): extracts recurring VEVENTs
// (timetable classes) from an exported calendar .ics file into
// TimetableData.classes[] candidates. Zero new dependencies.
//
// Supported:
// - Folded lines (continuations starting with a space).
// - DTSTART/DTEND with UTC ("...Z"), with TZID=Asia/Kuala_Lumpur, and
//   date-only values; UTC is converted to Asia/Kuala_Lumpur (UTC+8).
// - RRULE:FREQ=WEEKLY (with or without BYDAY) → one class per weekday.
//   FREQ=DAILY → one class per weekday of the study week.
//
// Not supported (documented limitation): TZIDs other than
// Asia/Kuala_Lumpur are treated as local wall-clock times; EXDATE and
// COUNT/UNTIL are ignored. The user previews everything before applying.

import { addMinutes, format, parse, parseISO } from "date-fns";
import { weekday } from "@/lib/dates";
import type { Day, Hhmm, YMD } from "@/lib/schedule/types";

export interface IcsClassCandidate {
  name: string;
  day: Day;
  start: Hhmm;
  end: Hhmm;
}

interface IcsDateTime {
  date: YMD;
  hhmm: Hhmm;
}

const BYDAY_CODES: Record<string, Day> = {
  MO: 0,
  TU: 1,
  WE: 2,
  TH: 3,
  FR: 4,
  SA: 5,
  SU: 6,
};

function unfold(text: string): string[] {
  return text
    .replace(/\r?\n[ \t]/g, "")
    .replace(/\r/g, "")
    .split("\n");
}

function propertyOf(block: string[], name: string): { params: string; value: string } | null {
  const upper = name.toUpperCase();
  const line = block.find((l) => l.toUpperCase().startsWith(upper));
  if (!line) return null;
  const colon = line.indexOf(":");
  if (colon === -1) return null;
  return {
    params: line.slice(0, colon).slice(upper.length),
    value: line.slice(colon + 1),
  };
}

/** Convert an ICS date-time value to KL { date, hhmm }. UTC gets +8h. */
function toKuala(value: string, params: string): IcsDateTime | null {
  const raw = value.trim();
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/i);
  if (!match) return null;
  const [, y, mo, d, hh = "00", mm = "00", ss = "00", zulu] = match;
  const isUtc = zulu === "Z" || zulu === "z";
  const iso = `${y}-${mo}-${d}T${hh}:${mm}:${ss}`;
  const dateObj = parseISO(iso);
  if (Number.isNaN(dateObj.getTime())) return null;
  const shifted =
    isUtc ? addMinutes(dateObj, 480) : dateObj; // UTC → Asia/Kuala_Lumpur
  const date = format(shifted, "yyyy-MM-dd") as YMD;
  const hhmm = format(shifted, "HH:mm") as Hhmm;
  void params;
  void parse;
  void d;
  void ss;
  return { date, hhmm };
}

function minutesOf(hhmm: Hhmm): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function hhmmOf(min: number): Hhmm {
  const m = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` as Hhmm;
}

/**
 * Extract recurring events (timetable classes) from .ics text.
 * Returns [] when the file has no recurring events (the UI previews the
 * count before applying anything).
 */
export function parseIcsClasses(text: string): IcsClassCandidate[] {
  const lines = unfold(text);
  const out: IcsClassCandidate[] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper.startsWith("BEGIN:VEVENT")) {
      current = [];
      continue;
    }
    if (upper.startsWith("END:VEVENT") && current) {
      const candidates = eventToCandidates(current);
      out.push(...candidates);
      current = null;
      continue;
    }
    if (current) current.push(line);
  }
  return out.filter((c) => c.end > c.start);
}

function eventToCandidates(block: string[]): IcsClassCandidate[] {
  const summary = propertyOf(block, "SUMMARY");
  const dtstart = propertyOf(block, "DTSTART");
  const dtend = propertyOf(block, "DTEND");
  const rrule = propertyOf(block, "RRULE");
  if (!dtstart || !rrule) return [];

  const freq = /FREQ=(WEEKLY|DAILY)/i.exec(rrule.value);
  if (!freq) return []; // only recurring events become classes

  const start = toKuala(dtstart.value, dtstart.params);
  if (!start) return [];
  const endProp = dtend ? toKuala(dtend.value, dtend.params) : null;
  const startMin = minutesOf(start.hhmm);
  const endMin = endProp && endProp.date === start.date ? minutesOf(endProp.hhmm) : startMin + 60;
  const endHhmm = hhmmOf(endMin);

  const name = (summary?.value ?? "").replace(/^"|"$/g, "").trim() || "Imported class";

  const byday = /BYDAY=([A-Z,]+)/i.exec(rrule.value);
  const days: Day[] = byday
    ? byday[1]
        .split(",")
        .map((code) => BYDAY_CODES[code.trim().toUpperCase()])
        .filter((d): d is Day => d !== undefined)
    : [weekday(start.date) as Day];
  if (freq[1].toUpperCase() === "DAILY") {
    for (let d = 0 as Day; d <= 6; d = (d + 1) as Day) days.push(d);
  }
  if (days.length === 0) return [];

  const unique = [...new Set(days)];
  return unique.map((day) => ({ name, day, start: start.hhmm, end: endHhmm }));
}

/** Calendar date of an .ics datetime, for conflict previews. */
export function icsStartDate(value: string): YMD | null {
  const match = value.trim().match(/^(\d{4})(\d{2})(\d{2})/i);
  if (!match) return null;
  const parsed = parse(`${match[1]}-${match[2]}-${match[3]}`, "yyyy-MM-dd", new Date(0));
  if (Number.isNaN(parsed.getTime())) return null;
  return format(parsed, "yyyy-MM-dd") as YMD;
}

void minutesOf;
void addMinutes;
void parseISO;
