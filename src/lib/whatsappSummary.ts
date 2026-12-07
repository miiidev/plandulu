// WhatsApp group-assignment summary (W-F3): pure formatting, no React,
// no I/O. Turns a plan into clean WhatsApp markdown — bold title, due
// date, and steps grouped by owner with hours — ready for clipboard.

import { stepOwner } from "@/lib/schedule/allocate";
import { formatYMD } from "@/lib/dates";
import type { ScheduleDeliverable, ScheduleStep, YMD } from "@/lib/schedule/types";

export interface OwnershipHours {
  mineHours: number;
  teamHours: number;
}

/** Planned hours split by owner (whole hours, rounded up per owner). */
export function ownershipHours(steps: ScheduleStep[]): OwnershipHours {
  let mineHours = 0;
  let teamHours = 0;
  for (const step of steps) {
    if (stepOwner(step) === "Me") mineHours += step.est_hours;
    else teamHours += step.est_hours;
  }
  return {
    mineHours: Math.round(mineHours * 10) / 10,
    teamHours: Math.round(teamHours * 10) / 10,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface SummaryInput {
  title: string;
  dueDate: YMD | null;
  steps: ScheduleStep[];
  deliverables?: ScheduleDeliverable[];
}

/**
 * The WhatsApp-ready summary:
 *
 *   *BEN 3223 Report*
 *   Due: Fri 18 Dec
 *
 *   *Me* · 6h
 *   - Draft outline (1.5h)
 *   - Research (2h)
 *
 *   *Alex* · 4h
 *   - Slides (2h)
 */
export function whatsappSummary(input: SummaryInput): string {
  const { title, dueDate, steps } = input;
  const lines: string[] = [];
  lines.push(`*${title}*`);
  if (dueDate) lines.push(`Due: ${formatYMD(dueDate)}`);

  // Nearest confirmed due date wins when the top-level one is missing.
  const fallbackDue = input.deliverables
    ? input.deliverables
        .map((d) => d.due_date)
        .filter((d): d is string => d !== null)
        .sort()[0] ?? null
    : null;
  if (!dueDate && fallbackDue) lines.push(`Due: ${formatYMD(fallbackDue)}`);

  // Group steps by owner, preserving first-appearance order.
  const groups = new Map<string, ScheduleStep[]>();
  for (const step of steps) {
    const owner = stepOwner(step);
    const list = groups.get(owner) ?? [];
    list.push(step);
    groups.set(owner, list);
  }

  for (const [owner, ownerSteps] of groups) {
    const hours = round1(ownerSteps.reduce((sum, s) => sum + s.est_hours, 0));
    lines.push("");
    lines.push(`*${owner}* · ${hours}h`);
    for (const step of ownerSteps) {
      lines.push(`- ${step.title || "(step)"} (${round1(step.est_hours)}h)`);
    }
  }

  return lines.join("\n");
}
