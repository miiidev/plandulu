import { describe, expect, it } from "vitest";
import {
  backupFilename,
  buildBackup,
  parseBackup,
  summarizeBackup,
} from "@/lib/storage/backup";
import { timetable } from "./helpers";
import type { PlanData } from "@/lib/schedule/types";

const planData: PlanData = {
  version: 1,
  source: "ai",
  model: "test-model",
  deliverables: [
    {
      id: "d1",
      name: "Report",
      due_date: "2026-12-18",
      due_time: "23:59",
      due_date_assumed: false,
      date_confirmed: true,
      weight_percent: 100,
    },
  ],
  rubric: [],
  format_requirements: { word_count: null, citation_style: null, other: null },
  warnings: [],
  steps: [
    {
      id: "s1",
      order: 1,
      title: "Collect sources",
      est_hours: 2,
      linked_criterion: null,
      deliverable_id: "d1",
      uncertain: false,
      done: false,
      sessions: [
        { id: "s1-1", date: "2026-12-04", start: "08:00", end: "10:00", done: false },
      ],
      unscheduled_hours: 0,
    },
  ],
  settings: { bufferDays: 1 },
};

const plans = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Business Report",
    data: planData,
  },
];

describe("buildBackup / parseBackup", () => {
  it("round-trips through JSON", () => {
    const backup = buildBackup(timetable(), plans, "2026-12-02T10:00:00.000Z");
    const restored = parseBackup(JSON.stringify(backup));
    expect(restored).toEqual(backup);
  });

  it("round-trips a null timetable", () => {
    const backup = buildBackup(null, [], "2026-12-02T10:00:00.000Z");
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it("rejects an invalid file", () => {
    expect(parseBackup("not json at all")).toBe(null);
    expect(parseBackup(JSON.stringify({ version: 2, plans: [] }))).toBe(null);
    expect(parseBackup(JSON.stringify({ version: 1 }))).toBe(null); // missing keys
    expect(
      parseBackup(
        JSON.stringify({
          version: 1,
          exportedAt: "x",
          timetable: null,
          plans: [
            { id: "not-a-uuid", title: "T", data: planData },
          ],
        }),
      ),
    ).toBe(null);
  });
});

describe("backupFilename", () => {
  it("uses the assignment-divider prefix and the date", () => {
    expect(backupFilename("2026-12-02")).toBe(
      "assignment-divider-backup-2026-12-02.json",
    );
  });
});

describe("summarizeBackup", () => {
  it("describes plans and the timetable", () => {
    const withClasses = buildBackup(
      timetable({
        classes: [
          { id: "c1", day: 1, start: "09:00", end: "10:00", name: "Math" },
          { id: "c2", day: 2, start: "09:00", end: "10:00", name: "English" },
        ],
      }),
      plans,
      "2026-12-02T10:00:00.000Z",
    );
    expect(summarizeBackup(withClasses)).toBe("1 plan · timetable with 2 classes");

    const skipped = buildBackup(
      { ...timetable(), skipped: true, classes: [] },
      [],
      "2026-12-02T10:00:00.000Z",
    );
    expect(summarizeBackup(skipped)).toBe("0 plans · timetable skipped");

    const none = buildBackup(null, [], "2026-12-02T10:00:00.000Z");
    expect(summarizeBackup(none)).toBe("0 plans · no timetable");
  });
});
