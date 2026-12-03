// Phase 2 of the scheduler: lay out each day's allocated hours.
//
// For each day, the allocated pieces are ordered by deliverable due date,
// then step order, and placed chronologically in the day's free blocks
// starting with the earliest block. Pieces are split into sessions of at
// most 2 hours. A piece continues in the next free block when the current
// block runs out; blocks (or block remainders) with less than 30 minutes
// usable are never used. Session start/end times are on the 15-minute grid
// (block starts are rounded up, ends rounded down to the grid).

import { floorTo15, fromMinutes, hoursToMinutes, roundUpTo15 } from "./time";
import type { FreeBlock } from "./freeTime";
import type { Piece, Session, YMD } from "./types";

export const MAX_SESSION_MIN = 120; // sessions are at most 2 hours
export const MIN_SESSION_MIN = 30; // never place into < 30 usable minutes

interface GridBlock {
  start: number;
  end: number;
  /** Next free minute inside this block. */
  cursor: number;
}

function toGridBlocks(blocks: FreeBlock[]): GridBlock[] {
  return blocks
    .map((b) => ({ start: roundUpTo15(b.start), end: floorTo15(b.end) }))
    .filter((b) => b.end - b.start >= MIN_SESSION_MIN)
    .map((b) => ({ ...b, cursor: b.start }));
}

export interface LayoutDayResult {
  sessions: Session[];
  /** The same sessions grouped by step id. */
  sessionsByStep: Map<string, Session[]>;
  /** Minutes that could not be placed (grid rounding / tiny remainders). */
  leftoverByStep: Map<string, number>;
}

/**
 * Place one day's pieces into its free blocks.
 *
 * `idCounter` maps stepId -> last used session number, so generated ids
 * ("{stepId}-{n}") continue after kept sessions and never collide.
 *
 * `breakMinutes` (F7): after each placed session the block cursor advances
 * by this many minutes before the next session on the same day. A break
 * never crosses a free block: when it does not fit in what remains, the
 * block is simply exhausted and the next block starts fresh. The day's
 * capacity math (Phase 1) is unchanged — breaks only affect layout.
 */
export function layoutDay(
  date: YMD,
  pieces: Piece[],
  blocks: FreeBlock[],
  idCounter: Map<string, number> = new Map(),
  breakMinutes = 0,
): LayoutDayResult {
  const sessions: Session[] = [];
  const sessionsByStep = new Map<string, Session[]>();
  const leftoverByStep = new Map<string, number>();
  const grid = toGridBlocks(blocks);

  // Order: deliverable due date first, then step order.
  const sorted = [...pieces].sort((a, b) =>
    a.dueDate < b.dueDate
      ? -1
      : a.dueDate > b.dueDate
        ? 1
        : a.stepOrder - b.stepOrder,
  );

  const counter = idCounter;
  for (const piece of sorted) {
    let remaining = hoursToMinutes(piece.hours);

    // Too small to ever form a session.
    if (remaining < MIN_SESSION_MIN) {
      leftoverByStep.set(piece.stepId, (leftoverByStep.get(piece.stepId) ?? 0) + remaining);
      continue;
    }

    for (const block of grid) {
      if (remaining <= 0) break;
      // Keep placing sessions into this block until it is exhausted or the
      // piece is done (a piece continues across sessions and blocks).
      while (remaining > 0) {
        const available = block.end - block.cursor;
        if (available < MIN_SESSION_MIN) break; // block has < 30 min left

        const length = Math.min(remaining, MAX_SESSION_MIN, available);
        const start = block.cursor;
        const end = start + length;

        const n = (counter.get(piece.stepId) ?? 0) + 1;
        counter.set(piece.stepId, n);
        const session: Session = {
          id: `${piece.stepId}-${n}`,
          date,
          start: fromMinutes(start),
          end: fromMinutes(end),
          done: false,
        };
        sessions.push(session);
        const list = sessionsByStep.get(piece.stepId) ?? [];
        list.push(session);
        sessionsByStep.set(piece.stepId, list);

        block.cursor = end;
        remaining -= length;
        // F7: mandatory break before the next session in this block. When
        // the break would cross the block's edge it is dropped (cursor at
        // the edge means no more sessions fit here).
        if (breakMinutes > 0) {
          block.cursor = Math.min(end + breakMinutes, block.end);
        }
      }
    }

    if (remaining > 0) {
      leftoverByStep.set(piece.stepId, (leftoverByStep.get(piece.stepId) ?? 0) + remaining);
    }
  }

  return { sessions, sessionsByStep, leftoverByStep };
}
