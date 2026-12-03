import { describe, expect, it } from "vitest";
import { buildPushes, type CronRow } from "../src/lib/push/cronPayloads";
import { isDueSoon } from "../src/lib/push/window";

// 2026-12-03 is a Thursday. "now" is 10:00 (600 minutes).
const TODAY = "2026-12-03";

const row = (overrides: Partial<CronRow> = {}): CronRow => ({
  endpoint: "https://push.example/1",
  p256dh: "k",
  auth: "a",
  plan_id: "plan-1",
  plan_title: "Marketing essay",
  session_id: "s1-1",
  session_date: TODAY,
  session_start: "10:00",
  session_end: "12:00",
  step_title: "Draft the essay",
  ...overrides,
});

describe("isDueSoon", () => {
  const session = (start: string, done = false) => ({
    date: TODAY,
    start,
    done,
  });

  it("fires exactly at the session start (the cron minute)", () => {
    expect(isDueSoon(session("10:00"), TODAY, 600)).toBe(true);
  });

  it("fires within the 15-minute window after now", () => {
    expect(isDueSoon(session("10:14"), TODAY, 600)).toBe(true);
    expect(isDueSoon(session("10:15"), TODAY, 600)).toBe(false);
  });

  it("ignores past sessions, later sessions, done sessions and other days", () => {
    expect(isDueSoon(session("09:59"), TODAY, 600)).toBe(false);
    expect(isDueSoon(session("11:00"), TODAY, 600)).toBe(false);
    expect(isDueSoon(session("10:00", true), TODAY, 600)).toBe(false);
    expect(isDueSoon({ ...session("10:00"), date: "2026-12-04" }, TODAY, 600)).toBe(false);
  });

  it("window is configurable", () => {
    expect(isDueSoon(session("10:29"), TODAY, 600, 30)).toBe(true);
  });
});

describe("buildPushes", () => {
  it("builds one push per due session with friendly copy", () => {
    const pushes = buildPushes([row({ session_start: "10:00" })], TODAY, 600);
    expect(pushes).toHaveLength(1);
    expect(pushes[0].payload.title).toBe("Time to study: Draft the essay");
    expect(pushes[0].payload.body).toBe(
      "Marketing essay · 10:00 am–12:00 pm today",
    );
    expect(pushes[0].payload.url).toBe("/plan?id=plan-1");
    expect(pushes[0].payload.tag).toBe("plan-1-s1-1");
    expect(pushes[0].subscription.endpoint).toBe("https://push.example/1");
  });

  it("skips rows outside the window", () => {
    const pushes = buildPushes(
      [row({ session_start: "08:00" }), row({ session_start: "15:00" })],
      TODAY,
      600,
    );
    expect(pushes).toHaveLength(0);
  });

  it("deduplicates the same endpoint+session appearing twice", () => {
    const pushes = buildPushes([row(), row()], TODAY, 600);
    expect(pushes).toHaveLength(1);
  });

  it("sends separate pushes for two due sessions in the window", () => {
    const pushes = buildPushes(
      [row({ session_id: "s1-1", session_start: "10:00" }), row({ session_id: "s1-2", session_start: "10:10" })],
      TODAY,
      600,
    );
    expect(pushes).toHaveLength(2);
  });
});
