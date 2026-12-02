import { createClient } from "@/lib/supabase/server";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import { defaultTimetable } from "@/lib/timetableValidation";
import TimetableEditor from "./timetable-editor";

export const metadata = { title: "Timetable" };

// Server side: verify the user (the (app) layout already did) and load the
// stored timetable, then hand it to the client editor.
export default async function TimetablePage() {
  const supabase = await createClient();

  let initial = null;
  let loadError = false;
  try {
    initial = await loadTimetable(supabase);
  } catch {
    loadError = true;
  }

  return (
    <TimetableEditor
      initial={initial ?? defaultTimetable()}
      isNew={initial === null}
      loadError={loadError}
    />
  );
}
