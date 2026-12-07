import { createClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/auth";
import { loadAllPlans } from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import WeekView, { type WeekPlanDoc } from "./week-view";

export const metadata = { title: "Week" };

// The Week canvas's data loads on the SERVER (all plans at once, W-F1
// multi-plan) so the first paint already contains the grid. The client
// view owns the clock, the plan filter and the tick/hold-to-move
// interactions.
export default async function WeekPage() {
  const supabase = await createClient();
  const [user, plans, timetable] = await Promise.all([
    getVerifiedUser(),
    loadAllPlans(supabase).catch(() => []),
    loadTimetable(supabase).catch(() => null),
  ]);
  if (!user) {
    return null;
  }

  const docs: WeekPlanDoc[] = plans.map((p) => ({
    id: p.id,
    title: p.title,
    data: p.data,
  }));

  return <WeekView plans={docs} timetable={timetable} />;
}
