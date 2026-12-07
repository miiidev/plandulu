"use client";

import { useState } from "react";
import NowView from "@/app/(app)/now-view";
import WeekView from "@/app/(app)/week/week-view";
import StepSheet from "@/app/(app)/step-sheet";
import AiReadingCard from "@/app/(app)/ai-reading-card";
import type {
  PlanData,
  ScheduleDeliverable,
  ScheduleStep,
  Session,
  TimetableData,
} from "@/lib/schedule/types";

// Dev-only preview: renders the REAL Now / Week screens and the R9 Step
// Sheet with sample data so layout, responsiveness and interactions can be
// checked at 390 / 834 / 1280 without signing in. Same pattern as
// /dev/scheduler and /dev/calendar. Everything here is static sample input.

function sampleSession(
  id: string,
  date: string,
  start: string,
  end: string,
  done: boolean,
): Session {
  return { id, date, start, end, done };
}

function sampleStep(
  id: string,
  order: number,
  estHours: number,
  deliverableId: string | null,
  extra: Partial<ScheduleStep> = {},
): ScheduleStep {
  return {
    id,
    order,
    title: `Step ${id}`,
    est_hours: estHours,
    linked_criterion: null,
    deliverable_id: deliverableId,
    uncertain: false,
    done: false,
    sessions: [],
    unscheduled_hours: 0,
    ...extra,
  };
}

function sampleDeliverable(id: string, dueDate: string): ScheduleDeliverable {
  return {
    id,
    name: `Deliverable ${id}`,
    due_date: dueDate,
    due_time: null,
    date_confirmed: true,
    weight_percent: null,
  } as ScheduleDeliverable;
}

// A class on TODAY's weekday so the R8 in-gap empty card actually shows
// (its presence depends on real classes existing today).
const todayDow = (new Date().getDay() + 6) % 7; // JS Sun=0 -> Mon=0

const sampleTimetable: TimetableData = {
  version: 1,
  skipped: false,
  studyWindow: { start: "08:00", end: "22:00" },
  maxHoursPerDay: 4,
  breakMinutes: 0,
  preferredTime: null,
  classes: [
    // Real-world long class names — these are what break truncation.
    {
      id: "c0",
      day: todayDow,
      start: "11:00",
      end: "13:00",
      name: "Entrepreneurship and Business Planning (Section 4)",
    },
    {
      id: "c2",
      day: (todayDow + 1) % 7,
      start: "18:00",
      end: "20:00",
      name: "BMK 31103 Strategic Marketing Management Lecture",
    },
    {
      id: "c3",
      day: (todayDow + 2) % 7,
      start: "09:00",
      end: "10:30",
      name: "LAB 3012",
    },
  ],
  daysOff: [],
  busy: [],
};

const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kuala_Lumpur",
}).format(new Date());
const nextWeek = new Date(Date.now() + 11 * 86400000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Kuala_Lumpur" },
);

function samplePlan(id: string): PlanData {
  return {
    title: "",
    settings: { bufferDays: 1 },
    deliverables: [
      {
        ...sampleDeliverable("d1", nextWeek),
        name: "Final report",
        weight_percent: 60,
      },
      {
        ...sampleDeliverable("d2", nextWeek),
        name: "Slide deck",
        weight_percent: 25,
      },
    ],
    rubric: [],
    steps: [
      sampleStep("s1", 1, 2, "d1", {
        title: "Library research & sources",
        sessions: [
          sampleSession(`${id}-s1-1`, today, "09:00", "10:00", true),
          sampleSession(`${id}-s1-2`, today, "14:00", "16:00", false),
          // Command Deck: a 3-day study streak (yesterday + Monday done).
          sampleSession(`${id}-s1-y`, yesterday, "09:00", "10:00", true),
          sampleSession(`${id}-s1-m`, day2Ago, "09:00", "10:00", true),
        ],
      }),
      sampleStep("s2", 2, 2, "d1", {
        title: "Draft report outline",
        sessions: [sampleSession(`${id}-s2-1`, today, "20:30", "22:00", false)],
      }),
      sampleStep("s3", 3, 1, "d2", { title: "Collect slide assets" }),
    ],
  } as unknown as PlanData;
}

const tomorrow = new Date(Date.now() + 1 * 86400000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Kuala_Lumpur" },
);
const day2Ago = new Date(Date.now() + 2 * -86400000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Kuala_Lumpur" },
);
const yesterday = new Date(Date.now() - 1 * 86400000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Kuala_Lumpur" },
);
const dayAfter = new Date(Date.now() + 2 * 86400000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Kuala_Lumpur" },
);
const inFourDays = new Date(Date.now() + 4 * 86400000).toLocaleDateString(
  "en-CA",
  { timeZone: "Asia/Kuala_Lumpur" },
);

const PLANS = [
  {
    id: "p1",
    title: "BEN 3223 Entrepreneurship and Business Plan Individual Report",
    data: samplePlan("p1"),
  },
  {
    id: "p2",
    title: "STAT 2101 Statistics for Applied Science Group Assignment",
    data: {
      title: "",
      settings: { bufferDays: 1 },
      deliverables: [
        {
          ...sampleDeliverable("d3", nextWeek),
          name: "Data analysis",
          weight_percent: 40,
        },
      ],
      rubric: [],
      steps: [
        sampleStep("s4", 1, 2, "d3", {
          title: "Clean survey dataset",
          sessions: [
            sampleSession("p2-s4-1", tomorrow, "10:00", "11:00", false),
            sampleSession("p2-s4-2", tomorrow, "15:00", "17:00", false),
          ],
        }),
        sampleStep("s5", 2, 2, "d3", {
          title: "Run regression & plots",
          sessions: [
            sampleSession("p2-s5-1", dayAfter, "14:00", "16:00", false),
          ],
        }),
      ],
    } as unknown as PlanData,
  },
  {
    id: "p3",
    title: "CMSK 1715 Computer Networks Lab Report",
    data: {
      title: "",
      settings: { bufferDays: 1 },
      deliverables: [
        {
          ...sampleDeliverable("d4", inFourDays),
          name: "Packet trace report",
          weight_percent: 20,
        },
      ],
      rubric: [],
      steps: [
        sampleStep("s6", 1, 1.5, "d4", {
          title: "Capture Wireshark trace",
          sessions: [sampleSession("p3-s6-1", today, "17:00", "18:30", false)],
        }),
        sampleStep("s7", 2, 1.5, "d4", {
          title: "Annotate TCP handshake diagrams",
          sessions: [
            sampleSession("p3-s7-1", tomorrow, "15:00", "16:30", false),
          ],
        }),
      ],
    } as unknown as PlanData,
  },
];

type Mode = "now" | "now-empty" | "week" | "sheet" | "reading";

export default function UiPreviewPage() {
  const [mode, setMode] = useState<Mode>("now");
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-background">
      <nav
        aria-label="Preview mode"
        className="sticky top-0 z-50 flex flex-wrap gap-2 border-b border-line bg-surface px-4 py-2"
      >
        {(
          [
            ["now", "Now (3 plans)"],
            ["now-empty", "Now empty (R8)"],
            ["week", "Week (3 plans)"],
            ["sheet", "R9 Step Sheet"],
            ["reading", "AI reading card"],
          ] as Array<[Mode, string]>
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => (m === "sheet" ? setSheetOpen(true) : setMode(m))}
            aria-pressed={m === "sheet" ? sheetOpen : mode === m}
            className={`min-h-9 rounded-full px-3 text-[12px] font-semibold ${
              (m === "sheet" ? sheetOpen : mode === m)
                ? "bg-primary text-white"
                : "border border-line bg-surface text-muted"
            }`}
          >
            {label}
          </button>
        ))}
        <p className="w-full text-[10px] text-faint">
          dev preview · sample data · the real screens render from live data
        </p>
      </nav>

      {mode === "reading" ? (
        <div className="mx-auto w-full max-w-md px-4 py-6">
          <AiReadingCard />
        </div>
      ) : null}

      {mode === "now" ? (
        <NowView plans={PLANS} timetable={sampleTimetable} />
      ) : null}
      {mode === "now-empty" ? (
        <NowView plans={[]} timetable={sampleTimetable} />
      ) : null}
      {mode === "week" ? (
        <WeekView plans={PLANS} timetable={sampleTimetable} />
      ) : null}

      <StepSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        deliverable={PLANS[0].data.deliverables[0]}
        steps={PLANS[0].data.steps.filter((s) => s.deliverable_id === "d1")}
        onToggleStep={() => undefined}
      />

      {/* Bottom spacer so the mobile tab-bar area of the screens is visible */}
      {mode !== "week" ? <div className="h-20" /> : null}
    </div>
  );
}
