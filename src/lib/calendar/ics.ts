// Calendar export (phase 2 feature F2): turn a plan's not-done sessions into
// a valid iCalendar (RFC 5545) VCALENDAR string, downloaded client-side from
// the Plan screen. No server route, no storage — like the backup export.
//
// Timezone: Asia/Kuala_Lumpur via an inline VTIMEZONE with a fixed +08:00
// offset (Malaysia has no DST), and `TZID=Asia/Kuala_Lumpur` on every
// DTSTART/DTEND. No Date.now() reads — DTSTAMP is passed in by the caller,
// so the module stays pure and testable.
//
// Done sessions are EXCLUDED on purpose: the calendar should contain the
// work that is still ahead. (Noted in PROGRESS.md.)

import type { PlanData } from "@/lib/schedule/types";

/** The TZID used on every event (and the inline VTIMEZONE). */
export const ICS_TZID = "Asia/Kuala_Lumpur";

/**
 * Escape a TEXT property value (RFC 5545 §3.3.11): backslash, semicolon,
 * comma, and newlines become literal \n.
 */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** UTF-8 byte length of a code point (1–4 octets). */
function codePointOctets(cp: number): number {
  if (cp < 0x80) return 1;
  if (cp < 0x800) return 2;
  if (cp < 0x10000) return 3;
  return 4;
}

/**
 * Fold one content line to 75 octets per RFC 5545 §3.1: each continuation
 * starts with CRLF + a single space. Splits on code point boundaries so
 * multi-byte characters (emoji etc.) are never broken.
 */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  // First line holds up to 75 octets; continuations hold up to 74 because
  // the inserted single space counts toward their physical line.
  let limit = 75;
  for (const ch of line) {
    const b = codePointOctets(ch.codePointAt(0)!);
    if (bytes + b > limit) {
      parts.push(current);
      current = ch;
      bytes = b;
      limit = 74;
    } else {
      current += ch;
      bytes += b;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join("\r\n ");
}

/** "2026-12-18" + "14:00" -> "20261218T140000" (floating local time). */
export function icsDateTime(ymd: string, hhmm: string): string {
  return `${ymd.replaceAll("-", "")}T${hhmm.replaceAll(":", "")}00`;
}

/** "2026-12-03T04:56:07.123Z" (ISO) -> "20261203T045607Z" (DTSTAMP). */
export function icsStamp(isoUtc: string): string {
  return `${isoUtc.slice(0, 19).replace(/[-:]/g, "")}Z`;
}

/** A safe download file name from the plan title. */
export function icsFilename(planTitle: string): string {
  const slug = planTitle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return `plandulu-${slug || "plan"}.ics`;
}

export interface PlanToIcsOptions {
  /** DTSTAMP value, e.g. icsStamp(new Date().toISOString()). */
  stamp?: string;
  /** The plan row's title (lives outside the PlanData document). */
  planTitle?: string;
}

/**
 * The whole calendar as one string with CRLF line endings. One VEVENT per
 * NOT-done session; done sessions are excluded. `stamp` defaults to a fixed
 * value so callers that do not care about DTSTAMP still get valid output.
 */
export function planToIcs(
  plan: PlanData,
  planId: string,
  options: PlanToIcsOptions = {},
): string {
  const stamp = options.stamp ?? "19700101T000000Z";
  const title = options.planTitle?.trim() || "Untitled assignment";

  const deliverableName = new Map<string, string>();
  for (const d of plan.deliverables) {
    deliverableName.set(d.id, d.name);
  }

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PlanDulu//Assignment Divider//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VTIMEZONE",
    `TZID:${ICS_TZID}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0800",
    "TZOFFSETTO:+0800",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  for (const step of plan.steps) {
    for (const session of step.sessions) {
      if (session.done) continue;
      const deliverable =
        step.deliverable_id !== null
          ? deliverableName.get(step.deliverable_id)
          : undefined;
      const description = [deliverable, title]
        .filter((s) => s !== undefined)
        .join(" — ");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${planId}-${session.id}@plandulu`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=${ICS_TZID}:${icsDateTime(session.date, session.start)}`,
        `DTEND;TZID=${ICS_TZID}:${icsDateTime(session.date, session.end)}`,
        `SUMMARY:${escapeIcsText(step.title)}`,
        `DESCRIPTION:${escapeIcsText(description)}`,
        "END:VEVENT",
      );
    }
  }

  lines.push("END:VCALENDAR");
  // Fold every content line, then join with CRLF and end with CRLF.
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Download the plan's calendar as a client-side blob (no server route). */
export function downloadPlanIcs(
  plan: PlanData,
  planId: string,
  planTitle: string,
): void {
  if (typeof window === "undefined") return;
  const ics = planToIcs(plan, planId, {
    stamp: icsStamp(new Date().toISOString()),
    planTitle,
  });
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = icsFilename(planTitle);
  link.click();
  URL.revokeObjectURL(url);
}
