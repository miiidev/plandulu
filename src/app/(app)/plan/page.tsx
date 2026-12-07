import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { listPlans, loadPlan } from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import PlanView, { type PlanInitial } from "./plan-view";

export const metadata = { title: "Plan" };

// The Plan screen's initial data loads on the SERVER (parallel where
// possible) so the first paint already contains the plan list. `?id=`
// selects a plan; the default is the most recent one. The client view
// keeps its own reload path for plan management (rename/delete).
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createClient();
  const sp = await searchParams;
  const idParam = typeof sp.id === "string" ? sp.id : undefined;
  const timetablePromise = loadTimetable(supabase).catch(() => null);

  const initial: PlanInitial = {
    plans: [],
    current: null,
    timetable: null,
    empty: false,
    loadError: null,
  };
  try {
    initial.plans = await listPlans(supabase);
    if (initial.plans.length === 0) {
      initial.empty = true;
    } else {
      const targetId =
        idParam && initial.plans.some((p) => p.id === idParam)
          ? idParam
          : initial.plans[0].id;
      initial.current = await loadPlan(supabase, targetId);
      if (!initial.current) {
        initial.loadError = "That plan could not be loaded.";
      }
    }
  } catch {
    initial.loadError = "Could not load the plan.";
  }
  initial.timetable = await timetablePromise;

  return (
    <Suspense fallback={<p className="text-[13px] leading-5 text-muted">Loading…</p>}>
      <PlanView initial={initial} />
    </Suspense>
  );
}
