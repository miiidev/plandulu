import { describe, expect, it } from "vitest";
import {
  catchUpSummary,
  findWorkAheadCandidate,
  pullSessionIntoGap,
  studyMomentum,
  tomorrowPreview,
  upcomingDeadlines,
  type DeckPlan,
} from "@/lib/nowDeck";
import type { PlanData, TimetableData } from "@/lib/schedule/types";

// Deterministic fixtures — TODAY is Wed 2026-12-09 (weekday index 2).
const TODAY = "2026-12-09";
const YESTERDAY = "2026-12-08";
const TOMORROW = "2026-12-10";
const DAY2 = "2026-12-07"; // Mon
const NEXT_WEEK = "2026-12-16"; // Wed next week

function session(
  id: string,
  date: string,
  start: string,
  end: string,
  done = false,
) {
  return { id, date, start, end, done };
}

function step(
  id: string,
  title: string,
  deliverableId: string | null,
  sessions: Array<ReturnType<typeof session>>,
  extra: { unscheduled_hours?: number; done?: boolean } = {},
) {
  return {
    id,
    order: 1,
    title,
    est_hours: sessions.reduce(
      (sum, s) =>
        sum +
        (Number(s.end.slice(0, 2)) * 60 +
          Number(s.end.slice(3)) -
          (Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3)))) /
          60,
      0,
    ),
    linked_criterion: null,
    deliverable_id: deliverableId,
    uncertain: false,
    done: extra.done ?? false,
    sessions,
    unscheduled_hours: extra.unscheduled_hours ?? 0,
  };
}

function deliverable(
  id: string,
  name: string,
  dueDate: string | null,
  weightPercent: number | null = null,
) {
  return {
    id,
    name,
    due_date: dueDate,
    due_time: null,
    due_date_assumed: false,
    date_confirmed: dueDate !== null,
    weight_percent: weightPercent,
  };
}

function plan(
  id: string,
  title: string,
  opts: {
    deliverables?: Array<ReturnType<typeof deliverable>>;
    steps?: Array<ReturnType<typeof step>>;
  } = {},
): DeckPlan {
  const data: PlanData = {
    version: 1,
    source: "ai",
    model: null,
    deliverables: opts.deliverables ?? [],
    rubric: [],
    format_requirements: {
      word_count: null,
      citation_style: null,
      other: null,
    },
    warnings: [],
    steps: opts.steps ?? [],
    settings: { bufferDays: 1 },
  };
  return { id, title, data };
}

const timetable: TimetableData = {
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 4,
  breakMinutes: 0,
  preferredTime: null,
  classes: [
    {
      id: "c1",
      day: 3,
      start: "09:00",
      end: "11:00",
      name: "Statistics Lecture",
    },
    { id: "c2", day: 3, start: "14:00", end: "16:00", name: "Networks Lab" },
  ],
  daysOff: [],
  busy: [],
};

describe("upcomingDeadlines", () => {
  it("sorts chronologically (overdue first) and computes step progress", () => {
    const plans = [
      plan("p1", "BEN 3223 Report", {
        deliverables: [
          deliverable("d2", "Slides", TOMORROW, 25),
          deliverable("d1", "Final report", NEXT_WEEK, 60),
          deliverable("d0", "Overdue essay", YESTERDAY, 15),
        ],
        steps: [
          step("s1", "Slides draft", "d2", []),
          step("s2", "Report outline", "d1", [
            session("x1", TODAY, "09:00", "10:00", true),
            session("x2", TOMORROW, "09:00", "10:00", false),
          ]),
        ],
      }),
    ];
    const items = upcomingDeadlines(plans, TODAY);
    expect(items.map((i) => i.deliverableId)).toEqual(["d0", "d2", "d1"]);
    expect(items[0].daysLeft).toBe(-1); // overdue
    expect(items[1].daysLeft).toBe(1);
    expect(items[1].doneSteps).toBe(0);
    expect(items[1].totalSteps).toBe(1);
    expect(items[1].courseTag).toBe("BEN 3223");
    expect(items[1].weightPercent).toBe(25);
  });

  it("skips deliverables whose linked steps are all finished (but keeps stepless ones)", () => {
    const plans = [
      plan("p1", "CMSK 1715 Lab", {
        deliverables: [
          deliverable("d-done", "Finished quiz", TOMORROW),
          deliverable("d-open", "Open report", NEXT_WEEK),
          deliverable("d-stepless", "No steps yet", DAY2),
        ],
        steps: [
          step("s1", "Quiz prep", "d-done", [
            session("x", TODAY, "09:00", "10:00", true),
          ]),
        ],
      }),
    ];
    const items = upcomingDeadlines(plans, TODAY);
    expect(items.map((i) => i.deliverableId)).toEqual(["d-stepless", "d-open"]);
  });

  it("respects the limit cap", () => {
    const plans = [
      plan("p1", "P", {
        deliverables: [
          deliverable("d1", "A", "2026-12-10"),
          deliverable("d2", "B", "2026-12-11"),
          deliverable("d3", "C", "2026-12-12"),
          deliverable("d4", "D", "2026-12-13"),
          deliverable("d5", "E", "2026-12-14"),
        ],
      }),
    ];
    expect(upcomingDeadlines(plans, TODAY)).toHaveLength(4);
    expect(upcomingDeadlines(plans, TODAY, 2)).toHaveLength(2);
    expect(upcomingDeadlines(plans, TODAY, 2)[1].deliverableId).toBe("d2");
  });

  it("ignores deliverables without a due date", () => {
    const plans = [
      plan("p1", "P", { deliverables: [deliverable("d1", "No date", null)] }),
    ];
    expect(upcomingDeadlines(plans, TODAY)).toEqual([]);
  });
});

describe("studyMomentum", () => {
  it("reports zero momentum for a brand-new student", () => {
    const m = studyMomentum([], TODAY);
    expect(m).toEqual({
      todayDoneMin: 0,
      todayTotalMin: 0,
      weekDoneCount: 0,
      weekTotalCount: 0,
      streakDays: 0,
      studiedToday: false,
    });
  });

  it("counts today's done vs total minutes and week session counts", () => {
    const plans = [
      plan("p1", "P", {
        steps: [
          step("s1", "A", null, [
            session("x1", TODAY, "09:00", "10:30", true),
            session("x2", TODAY, "14:00", "16:00", false),
            session("x3", NEXT_WEEK, "09:00", "10:00", false), // outside week
          ]),
          step("s2", "B", null, [
            session("x4", YESTERDAY, "20:00", "21:00", true),
          ]),
        ],
      }),
    ];
    const m = studyMomentum(plans, TODAY);
    expect(m.todayDoneMin).toBe(90);
    expect(m.todayTotalMin).toBe(90 + 120);
    // Week = Mon 2026-12-07 .. Sun 2026-12-13 (NEXT_WEEK is outside).
    expect(m.weekTotalCount).toBe(3);
    expect(m.weekDoneCount).toBe(2);
    expect(m.studiedToday).toBe(true);
  });

  it("keeps a streak alive from yesterday before today's first tick", () => {
    const plans = [
      plan("p1", "P", {
        steps: [
          step("s1", "A", null, [
            session("y1", YESTERDAY, "09:00", "10:00", true),
            session("y2", DAY2, "09:00", "10:00", true),
            session("t1", TODAY, "18:00", "19:00", false), // not ticked yet
          ]),
        ],
      }),
    ];
    const m = studyMomentum(plans, TODAY);
    expect(m.studiedToday).toBe(false);
    expect(m.streakDays).toBe(2); // yesterday + Monday
  });

  it("extends the streak through today once something is ticked", () => {
    const plans = [
      plan("p1", "P", {
        steps: [
          step("s1", "A", null, [
            session("y1", YESTERDAY, "09:00", "10:00", true),
            session("y2", DAY2, "09:00", "10:00", true),
            session("t1", TODAY, "09:00", "10:00", true),
          ]),
        ],
      }),
    ];
    expect(studyMomentum(plans, TODAY).streakDays).toBe(3);
  });

  it("breaks the streak on a gap day", () => {
    const plans = [
      plan("p1", "P", {
        steps: [
          step("s1", "A", null, [
            session("old", "2026-12-05", "09:00", "10:00", true), // Sat, 4 days ago
            session("y1", YESTERDAY, "09:00", "10:00", true),
          ]),
        ],
      }),
    ];
    // Saturday done, Sunday nothing -> chain from yesterday is 1.
    expect(studyMomentum(plans, TODAY).streakDays).toBe(1);
  });
});

describe("catchUpSummary", () => {
  it("counts overdue sessions and rounds unscheduled hours", () => {
    const plans = [
      plan("p1", "P", {
        steps: [
          step(
            "s1",
            "A",
            null,
            [
              session("o1", YESTERDAY, "09:00", "10:00", false),
              session("o2", "2026-12-01", "09:00", "10:00", false),
              session("ok", TODAY, "09:00", "10:00", false),
              session("done", YESTERDAY, "11:00", "12:00", true), // done: not overdue
            ],
            { unscheduled_hours: 1.25 },
          ),
          step("s2", "B", null, [], { unscheduled_hours: 0.25 }),
        ],
      }),
    ];
    const c = catchUpSummary(plans, TODAY);
    expect(c.overdueSessions).toBe(2);
    expect(c.unscheduledHours).toBe(1.5);
    expect(c.hasCatchUp).toBe(true);
  });

  it("is a clean zero state with nothing overdue", () => {
    const plans = [
      plan("p1", "P", {
        steps: [
          step("s1", "A", null, [
            session("f", TOMORROW, "09:00", "10:00", false),
          ]),
        ],
      }),
    ];
    const c = catchUpSummary(plans, TODAY);
    expect(c).toEqual({
      overdueSessions: 0,
      unscheduledHours: 0,
      hasCatchUp: false,
    });
  });
});

describe("tomorrowPreview", () => {
  const plans = [
    plan("p1", "BEN 3223 Report", {
      steps: [
        step("s1", "Report drafting", null, [
          session("a", TOMORROW, "12:00", "14:00", false),
        ]),
      ],
    }),
    plan("p2", "CMSK 1715 Lab", {
      steps: [
        step("s2", "Lab write-up", null, [
          session("b", TOMORROW, "17:00", "18:30", false),
          session("c", TOMORROW, "19:00", "20:00", false),
        ]),
      ],
    }),
  ];

  it("deduplicates shared classes across plans and previews the day", () => {
    const t = tomorrowPreview(plans, timetable, TODAY);
    expect(t.date).toBe(TOMORROW);
    // Thursday: two classes in the shared timetable — counted ONCE each.
    expect(t.classCount).toBe(2);
    expect(t.sessionCount).toBe(3);
    expect(t.studyMinutes).toBe(120 + 90 + 60);
    expect(t.firstClass).toEqual({
      title: "Statistics Lecture",
      start: "09:00",
      end: "11:00",
      courseColor: "teal",
    });
    expect(t.topSessions).toHaveLength(2);
    expect(t.topSessions[0]).toMatchObject({
      title: "Report drafting",
      start: "12:00",
      end: "14:00",
      courseTag: "BEN 3223",
    });
    expect(t.topSessions[1].title).toBe("Lab write-up");
  });

  it("returns a wide-open tomorrow with no plans and no classes", () => {
    const t = tomorrowPreview([], timetable, "2026-12-12"); // Saturday (no classes)
    expect(t.classCount).toBe(0);
    expect(t.sessionCount).toBe(0);
    expect(t.studyMinutes).toBe(0);
    expect(t.firstClass).toBeNull();
    expect(t.topSessions).toEqual([]);
  });
});

describe("findWorkAheadCandidate", () => {
  const plans = [
    plan("p1", "BEN 3223 Report", {
      steps: [
        step("s1", "Too long for the gap", null, [
          session("big", TOMORROW, "09:00", "13:00", false), // 4h
        ]),
      ],
    }),
    plan("p2", "CMSK 1715 Lab", {
      steps: [
        step("s2", "Nearest fitting session", null, [
          session("fit", TOMORROW, "10:00", "12:00", false), // 2h
        ]),
        step("s3", "Later fitting session", null, [
          session("late", NEXT_WEEK, "09:00", "11:00", false), // 2h, farther
        ]),
        step("s4", "Already done", null, [
          session("done", TOMORROW, "13:00", "14:00", true),
        ]),
      ],
    }),
  ];

  it("picks the earliest fitting future session and snaps to 15 minutes", () => {
    const c = findWorkAheadCandidate(plans, TODAY, {
      startMin: 8 * 60 + 5,
      endMin: 12 * 60,
    });
    expect(c).not.toBeNull();
    expect(c!.sessionId).toBe("fit");
    expect(c!.planId).toBe("p2");
    expect(c!.stepId).toBe("s2");
    expect(c!.title).toBe("Nearest fitting session");
    expect(c!.courseTag).toBe("CMSK 1715");
    expect(c!.originalDate).toBe(TOMORROW);
    // 8:05 snaps up to 8:15; 2h session ends 10:15, inside the gap.
    expect(c!.targetStart).toBe(8 * 60 + 15);
    expect(c!.targetEnd).toBe(10 * 60 + 15);
    expect(c!.durationMin).toBe(120);
  });

  it("returns null when the gap is under 45 minutes", () => {
    expect(
      findWorkAheadCandidate(plans, TODAY, { startMin: 600, endMin: 640 }),
    ).toBeNull();
  });

  it("returns null when nothing fits inside the gap", () => {
    // Only the 4h session exists in range -> 1h gap can't fit it.
    const single = [plans[0]];
    expect(
      findWorkAheadCandidate(single, TODAY, { startMin: 600, endMin: 660 }),
    ).toBeNull();
  });

  it("returns null when there are no future sessions at all", () => {
    const past = [
      plan("p1", "P", {
        steps: [
          step("s1", "Past", null, [
            session("x", YESTERDAY, "09:00", "10:00", false),
          ]),
        ],
      }),
    ];
    expect(
      findWorkAheadCandidate(past, TODAY, { startMin: 600, endMin: 780 }),
    ).toBeNull();
  });

  it("never pulls a session that would end past the gap", () => {
    // Gap 8:00-9:30 (90m): targetStart snaps to 8:00, a 2h session would
    // end 10:00 > 9:30 -> null.
    expect(
      findWorkAheadCandidate(plans, TODAY, {
        startMin: 8 * 60,
        endMin: 9 * 60 + 30,
      }),
    ).toBeNull();
  });
});

describe("pullSessionIntoGap", () => {
  it("moves exactly one session and preserves everything else immutably", () => {
    const p = plan("p1", "P", {
      deliverables: [deliverable("d1", "Report", NEXT_WEEK, 60)],
      steps: [
        step("s1", "A", "d1", [
          session("keep1", TOMORROW, "09:00", "10:00", false),
          session("move", NEXT_WEEK, "14:00", "16:00", false),
        ]),
        step("s2", "B", null, [
          session("keep2", DAY2, "10:00", "11:00", false),
        ]),
      ],
    });
    const before = p.data;
    const next = pullSessionIntoGap(
      before,
      "s1",
      "move",
      TODAY,
      "15:00",
      "17:00",
    );

    // The moved session landed in today's slot, still not done.
    const movedStep = next.steps.find((s) => s.id === "s1")!;
    const moved = movedStep.sessions.find((x) => x.id === "move")!;
    expect(moved).toEqual({
      id: "move",
      date: TODAY,
      start: "15:00",
      end: "17:00",
      done: false,
    });
    // Every other session untouched.
    expect(movedStep.sessions.find((x) => x.id === "keep1")).toEqual({
      id: "keep1",
      date: TOMORROW,
      start: "09:00",
      end: "10:00",
      done: false,
    });
    expect(next.steps.find((s) => s.id === "s2")!.sessions).toEqual(
      before.steps.find((s) => s.id === "s2")!.sessions,
    );
    // Deliverables/settings preserved; original input not mutated.
    expect(next.deliverables).toEqual(before.deliverables);
    expect(
      before.steps
        .find((s) => s.id === "s1")!
        .sessions.find((x) => x.id === "move")!.date,
    ).toBe(NEXT_WEEK);
  });
});
