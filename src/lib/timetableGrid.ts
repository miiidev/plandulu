// Geometry for the drag-to-draw timetable grid (phase 2 feature F8).
//
// The grid is an INPUT METHOD, not a new data model: it maps screen slots
// to the same HH:MM times the list editor uses, and ALL validation stays in
// timetableValidation.ts (classIssues / validateTimetable). Pure and unit
// tested in tests/timetableGrid.test.ts.

import { isValidHhmm } from "@/lib/dates";

export const GRID_START_MIN = 8 * 60; // 08:00
export const GRID_END_MIN = 22 * 60; // 22:00
export const GRID_SLOT_MIN = 30; // snap granularity
/** 30-minute rows between 08:00 and 22:00. */
export const GRID_ROWS = (GRID_END_MIN - GRID_START_MIN) / GRID_SLOT_MIN; // 28

/** Row index (0..GRID_ROWS-1) -> "HH:MM" of the slot's START. */
export function slotToHhmm(row: number): string {
  const clamped = Math.max(0, Math.min(GRID_ROWS - 1, Math.round(row)));
  const minutes = GRID_START_MIN + clamped * GRID_SLOT_MIN;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * "HH:MM" -> row index, snapped DOWN to the 30-minute grid (a class
 * starting at 09:20 covers the 09:00 slot). Returns null for invalid or
 * out-of-range times.
 */
export function hhmmToSlot(hhmm: string): number | null {
  if (!isValidHhmm(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  const minutes = h * 60 + m;
  if (minutes < GRID_START_MIN || minutes >= GRID_END_MIN) return null;
  return Math.floor((minutes - GRID_START_MIN) / GRID_SLOT_MIN);
}

/** A class's height in rows; null when it does not fit the grid's range. */
export function classRows(cls: { start: string; end: string }): {
  from: number;
  to: number;
} | null {
  const from = hhmmToSlot(cls.start);
  if (from === null) return null;
  // An end on the grid boundary (22:00) maps one row past the last slot.
  const [h, m] = cls.end.split(":").map(Number);
  const isBoundary = h * 60 + m === GRID_END_MIN;
  const to = isBoundary ? GRID_ROWS : hhmmToSlot(cls.end);
  if (to === null || to <= from) return null;
  return { from, to };
}

/** Normalise a drag gesture (two row indices) into start/end rows. */
export function dragRange(
  fromRow: number,
  toRow: number,
): { start: number; end: number } | null {
  const a = Math.max(0, Math.min(GRID_ROWS - 1, Math.round(fromRow)));
  const b = Math.max(0, Math.min(GRID_ROWS - 1, Math.round(toRow)));
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  // At least one full 30-minute slot.
  if (end < start) return null;
  return { start, end };
}
