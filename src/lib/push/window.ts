// Pure due-window logic for the reminder cron (F9). The cron runs every 15
// minutes; a session gets exactly one push when its start falls in
// [now, now + window) on today's date (Malaysian time). A session starting
// exactly at the cron minute fires right as it begins.

import { toMinutes } from "@/lib/schedule/time";

export interface DueSessionLike {
  date: string;
  start: string;
  done: boolean;
}

/** True when the session is not done, is today, and starts within the window. */
export function isDueSoon(
  session: DueSessionLike,
  today: string,
  nowMinutes: number,
  windowMinutes = 15,
): boolean {
  if (session.done || session.date !== today) return false;
  const start = toMinutes(session.start);
  return start >= nowMinutes && start < nowMinutes + windowMinutes;
}

/** Current Malaysian date ("YYYY-MM-DD") and minutes-since-midnight. */
export function malaysiaNow(): { today: string; nowMinutes: number } {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const today = `${get("year")}-${get("month")}-${get("day")}`;
  const nowMinutes = Number(get("hour")) * 60 + Number(get("minute"));
  return { today, nowMinutes };
}
