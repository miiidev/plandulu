import { createClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/auth";
import { loadAllPlans } from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import NowView, { type NowPlanDoc } from "./now-view";

export const metadata = { title: "Now" };

// The Now screen's data loads on the SERVER (all plans at once, W-F1
// multi-plan) so the first paint already contains the timeline — no
// client-side waterfall, no skeleton flash. The client view owns the
// clock, the plan filter and the tick/move interactions. Auth verification
// shares the layout's request-cached getUser().
export default async function NowPage() {
  const supabase = await createClient();
  const [user, plans, timetable] = await Promise.all([
    getVerifiedUser(),
    loadAllPlans(supabase).catch(() => []),
    loadTimetable(supabase).catch(() => null),
  ]);
  if (!user) {
    // The (app) layout is the security boundary; this is a backstop.
    return null;
  }

  const docs: NowPlanDoc[] = plans.map((p) => ({
    id: p.id,
    title: p.title,
    data: p.data,
  }));

  return <NowView plans={docs} timetable={timetable} />;
}
