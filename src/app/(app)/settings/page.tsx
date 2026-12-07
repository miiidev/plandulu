import { createClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/auth";
import { formatHhmm } from "@/lib/dates";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import SettingsView from "./settings-view";

export const metadata = { title: "Settings" };

// The account metadata and timetable summary load on the SERVER (sharing
// the layout's request-cached getVerifiedUser()). Client view owns backup
// status and push reminder state.
export default async function SettingsPage() {
  const supabase = await createClient();

  const [user, timetable] = await Promise.all([
    getVerifiedUser(),
    loadTimetable(supabase).catch(() => null),
  ]);

  const timetableSummary = timetable
    ? `${formatHhmm(timetable.studyWindow.start)} – ${formatHhmm(timetable.studyWindow.end)} · Max ${timetable.maxHoursPerDay}h/day${
        timetable.breakMinutes > 0 ? ` · ${timetable.breakMinutes}m breaks` : ""
      }`
    : "8:00 am – 10:00 pm · Default hours";

  return (
    <SettingsView
      isAnonymous={user?.is_anonymous ?? false}
      userEmail={user?.email ?? null}
      timetableSummary={timetableSummary}
    />
  );
}
