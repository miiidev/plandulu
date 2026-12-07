"use client";

import { useState } from "react";
import TimetableCalendar from "@/app/(app)/timetable/timetable-calendar";
import type { Class } from "@/lib/schedule/types";

// Dev-only preview: renders the FullCalendar grid with sample classes so
// the skin can be checked without signing in. Same pattern as /dev/scheduler.

const SAMPLE: Class[] = [
  { id: "c1", day: 0, start: "09:00", end: "11:00", name: "CMSK 1715" },
  { id: "c7", day: 0, start: "11:00", end: "13:00", name: "BEN 3223" },
  { id: "c2", day: 1, start: "10:00", end: "12:00", name: "BEN 3223" },
  { id: "c3", day: 2, start: "11:00", end: "13:00", name: "CMSK 1715" },
  { id: "c4", day: 3, start: "09:00", end: "10:30", name: "CMSK 1715" },
  { id: "c5", day: 4, start: "12:00", end: "13:00", name: "Elective" },
  { id: "c6", day: 2, start: "13:00", end: "15:00", name: "LAB 3012" },
];


export default function CalendarPreviewPage() {
  // Hold state like the real editor so drag/move/repeat edits actually
  // show up on the preview grid.
  const [classes, setClasses] = useState<Class[]>(SAMPLE);
  return (
    <div className="min-h-dvh bg-background px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <p className="mb-4 font-mono text-[11px] text-muted">
          dev preview · TimetableCalendar · sample classes
        </p>
        <TimetableCalendar classes={classes} onChange={setClasses} />
      </div>
    </div>
  );
}
