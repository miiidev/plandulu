import { notFound } from "next/navigation";
import SchedulerLab from "./scheduler-lab";

// Development-only scheduler lab: edit sample inputs, run the scheduler,
// move sessions. Never available in production builds.
export default function DevSchedulerPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <h1 className="text-xl font-semibold tracking-tight">Scheduler lab</h1>
      <p className="mt-1 mb-6 text-[13px] leading-5 text-muted">
        Edit the JSON input (or load a preset), run the scheduler, and move
        sessions. Development only.
      </p>
      <SchedulerLab />
    </div>
  );
}
