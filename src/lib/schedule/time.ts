// Minute-of-day arithmetic for "HH:MM" strings. All values are minutes since
// local midnight. The 15-minute grid is used for session start/end times.

import type { Hhmm } from "./types";

export const QUARTER = 15;

/** "14:00" -> 840. */
export function toMinutes(hhmm: Hhmm): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** 840 -> "14:00". */
export function fromMinutes(minutes: number): Hhmm {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Round up to the next 15-minute boundary (10:07 -> 10:15). */
export function roundUpTo15(minutes: number): number {
  return Math.ceil(minutes / QUARTER) * QUARTER;
}

/** Round down to the previous 15-minute boundary. */
export function floorTo15(minutes: number): number {
  return Math.floor(minutes / QUARTER) * QUARTER;
}

/** Round to the nearest 15-minute boundary. */
export function roundTo15(minutes: number): number {
  return Math.round(minutes / QUARTER) * QUARTER;
}

/** Hours -> minutes, snapped to the 15-minute grid (nearest). */
export function hoursToMinutes(hours: number): number {
  return roundTo15(hours * 60);
}

/** Duration in minutes of a session given as HH:MM strings. */
export function durationMinutes(start: Hhmm, end: Hhmm): number {
  return toMinutes(end) - toMinutes(start);
}
