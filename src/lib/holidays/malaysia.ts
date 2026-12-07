// Curated Malaysian national public holidays (W-F4) for merging into the
// timetable's "days off".
//
// Fixed-date federal holidays are exact. Lunar-based dates (Chinese New
// Year, Wesak, Deepavali, Maal Hijra, the Prophet's birthday) are
// best-effort estimates for 2026–2027 — the user can remove any merged
// day from "Days off" in the editor afterwards.

import type { YMD } from "@/lib/schedule/types";

export interface MyHoliday {
  date: YMD;
  name: string;
}

export const MALAYSIA_HOLIDAYS: MyHoliday[] = [
  // 2026 (federal)
  { date: "2026-01-01", name: "New Year's Day" },
  { date: "2026-02-17", name: "Chinese New Year" },
  { date: "2026-05-01", name: "Labour Day" },
  { date: "2026-05-31", name: "Wesak Day" },
  { date: "2026-06-16", name: "Birthday of YDP Agong" }, // approx
  { date: "2026-08-31", name: "Merdeka Day" },
  { date: "2026-09-16", name: "Malaysia Day" },
  { date: "2026-11-08", name: "Deepavali" }, // approx
  { date: "2026-12-25", name: "Christmas Day" },
  // 2027 (federal)
  { date: "2027-01-01", name: "New Year's Day" },
  { date: "2027-02-06", name: "Chinese New Year" },
  { date: "2027-05-01", name: "Labour Day" },
  { date: "2027-05-20", name: "Wesak Day" }, // approx
  { date: "2027-08-31", name: "Merdeka Day" },
  { date: "2027-09-16", name: "Malaysia Day" },
  { date: "2027-11-06", name: "Deepavali" }, // approx
  { date: "2027-12-25", name: "Christmas Day" },
];

/** Union of the user's existing days off and the holidays, deduped + sorted. */
export function mergeHolidayDaysOff(
  existingDaysOff: YMD[],
  holidays: MyHoliday[] = MALAYSIA_HOLIDAYS,
): YMD[] {
  const set = new Set(existingDaysOff);
  for (const holiday of holidays) set.add(holiday.date);
  return [...set].sort();
}
