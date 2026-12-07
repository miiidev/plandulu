// Sample brief (Phase 3.1): a realistic, self-contained Malaysian
// university assignment brief first-time users can try in one tap.
// Pure module — no React, no I/O, unit tested.
//
// The due date is computed RELATIVE to `today` (11 days ahead) so the
// sample never goes stale or overdue. Clearly marked as a sample; the
// same privacy rules apply (the text is only pasted into the form, never
// stored or logged anywhere).

import { addDays, weekday } from "@/lib/dates";

/** How far ahead the sample's due date sits (never stale, never overdue). */
export const SAMPLE_BRIEF_DAYS_AHEAD = 11;

const WEEKDAYS_FULL = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "2026-12-18" -> "Friday, 18 December 2026". */
function formatFullDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS_FULL[weekday(date)]}, ${d} ${MONTHS_FULL[m - 1]} ${y}`;
}

/** The sample's due date, 11 days after `today` (YYYY-MM-DD). */
export function sampleDueDate(today: string): string {
  return addDays(today, SAMPLE_BRIEF_DAYS_AHEAD);
}

/** The full sample brief text with the due date filled in. */
export function sampleBriefText(today: string): string {
  const due = formatFullDate(sampleDueDate(today));
  return `SAMPLE BRIEF — safe to try. Nothing you paste is ever stored.

BEN 3223 Business Analytics — Individual Assignment (30% of coursework)

Submit a 2,000-word analytical report on a Malaysian company of your
choice, applying one framework covered in Weeks 1-6. Structure:
introduction with company background, analysis using the framework,
discussion of findings, and a data appendix.

Deliverables and weights: report 60%, 10-minute presentation slides
25%, appendix data tables 15%.

Due: ${due}, 11:59 pm, uploaded to the course portal as one PDF.

Estimated workload: 18 hours (report drafting 10h, slides 3h, data
appendix 3h, proofreading 2h).

Marking rubric: application of framework (30%), quality of analysis
(25%), use of supporting data (20%), structure and clarity (15%),
referencing (10%). APA 7th edition.`;
}
