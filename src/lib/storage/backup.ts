// Backup export/import (handover section 9).
//
// Export: one JSON file "assignment-divider-backup-YYYY-MM-DD.json" with
// { version: 1, exportedAt, timetable, plans: [...] }.
// Import: validated with Zod; the caller shows a summary and asks for
// confirmation before replacing the current data.
//
// The "last backup" date is stored in the browser (localStorage); it is
// fine if it is lost.

import { z } from "zod";
import {
  planDataSchema,
  timetableSchema,
  type PlanData,
  type TimetableData,
} from "@/lib/schedule/types";

export const backupPlanSchema = z.object({
  id: z.uuid(),
  title: z.string().min(1).max(200),
  data: planDataSchema,
});

export const backupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().min(1),
  timetable: timetableSchema.nullable(),
  plans: z.array(backupPlanSchema),
});

export type BackupPlan = z.infer<typeof backupPlanSchema>;
export type BackupFile = z.infer<typeof backupSchema>;

/** Build the backup document (exportedAt is injectable for tests). */
export function buildBackup(
  timetable: TimetableData | null,
  plans: Array<{ id: string; title: string; data: PlanData }>,
  exportedAt: string = new Date().toISOString(),
): BackupFile {
  return {
    version: 1,
    exportedAt,
    timetable,
    plans: plans.map((p) => ({ id: p.id, title: p.title, data: p.data })),
  };
}

/** The export file name for a given (Malaysian) today. */
export function backupFilename(today: string): string {
  return `assignment-divider-backup-${today}.json`;
}

/** Validate an imported file's text; null when invalid. */
export function parseBackup(text: string): BackupFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = backupSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Human summary of a backup, shown before confirming an import. */
export function summarizeBackup(backup: BackupFile): string {
  const planCount = `${backup.plans.length} plan${backup.plans.length === 1 ? "" : "s"}`;
  if (!backup.timetable) {
    return `${planCount} · no timetable`;
  }
  const classCount = backup.timetable.classes.length;
  const timetable =
    classCount === 0
      ? backup.timetable.skipped
        ? "timetable skipped"
        : "empty timetable"
      : `timetable with ${classCount} class${classCount === 1 ? "" : "es"}`;
  return `${planCount} · ${timetable}`;
}

const LAST_BACKUP_KEY = "last-backup-at";

/** Download the backup file (browser only) and record the date. */
export function downloadBackup(
  timetable: TimetableData | null,
  plans: Array<{ id: string; title: string; data: PlanData }>,
  today: string,
): void {
  if (typeof window === "undefined") return;
  const backup = buildBackup(timetable, plans);
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = backupFilename(today);
  link.click();
  URL.revokeObjectURL(url);
  recordLastBackupAt();
}

export function recordLastBackupAt(date: string = new Date().toISOString()): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, date);
  } catch {
    // Private mode or blocked storage: losing this is fine.
  }
}

export function getLastBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

/** Whole days since the last backup, or null when there has never been one. */
export function daysSinceLastBackup(now: Date = new Date()): number | null {
  const last = getLastBackupAt();
  if (!last) return null;
  const then = new Date(last);
  if (Number.isNaN(then.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - then.getTime()) / 86_400_000));
}
