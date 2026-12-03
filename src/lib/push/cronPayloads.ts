// Builds the notification payloads for the reminder cron (F9). Pure:
// takes the RPC rows (all not-done sessions for today, joined with push
// subscriptions), filters to the due window, and produces one push per
// (subscription, session). No content is logged anywhere.

import { formatHhmm } from "@/lib/dates";
import { isDueSoon } from "./window";
import type { WebPushSubscription } from "./send";

/** One row of public.due_soon_sessions. */
export interface CronRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  plan_id: string;
  plan_title: string;
  session_id: string;
  session_date: string;
  session_start: string;
  session_end: string;
  step_title: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface BuiltPush {
  subscription: WebPushSubscription;
  payload: PushPayload;
}

export function buildPushes(
  rows: CronRow[],
  today: string,
  nowMinutes: number,
  windowMinutes = 15,
): BuiltPush[] {
  const out: BuiltPush[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (
      !isDueSoon(
        { date: row.session_date, start: row.session_start, done: false },
        today,
        nowMinutes,
        windowMinutes,
      )
    ) {
      continue;
    }
    const tag = `${row.plan_id}-${row.session_id}`;
    const key = `${row.endpoint}|${tag}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      subscription: {
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
      },
      payload: {
        title: `Time to study: ${row.step_title}`,
        body: `${row.plan_title} · ${formatHhmm(row.session_start)}–${formatHhmm(row.session_end)} today`,
        url: `/plan?id=${row.plan_id}`,
        tag,
      },
    });
  }
  return out;
}
