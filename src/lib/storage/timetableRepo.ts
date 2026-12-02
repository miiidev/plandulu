// Timetable storage: load and upsert the single per-user row in
// public.timetables. The row is a small jsonb document validated with Zod
// (see supabase/schema.sql design notes). Row Level Security keeps every
// user inside their own row.

import type { SupabaseClient } from "@supabase/supabase-js";
import { timetableSchema, type TimetableData } from "@/lib/schedule/types";

/**
 * The user's stored timetable, or null when they have none yet (first
 * sign-in). A row that fails validation is treated as "no timetable" so the
 * screen starts from defaults instead of crashing.
 */
export async function loadTimetable(
  supabase: SupabaseClient,
): Promise<TimetableData | null> {
  const { data, error } = await supabase
    .from("timetables")
    .select("data")
    .maybeSingle();

  if (error) {
    throw new Error("Could not load the timetable.");
  }
  if (!data) return null;

  const parsed = timetableSchema.safeParse(data.data);
  return parsed.success ? parsed.data : null;
}

/** Validates and upserts the timetable. Throws a friendly error on failure. */
export async function saveTimetable(
  supabase: SupabaseClient,
  timetable: TimetableData,
): Promise<void> {
  // Validate before writing anything.
  const parsed = timetableSchema.parse(timetable);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Not signed in.");
  }

  const { error } = await supabase
    .from("timetables")
    .upsert({ user_id: user.id, data: parsed });

  if (error) {
    // Friendly message only — never surface raw provider errors.
    throw new Error("Could not save the timetable.");
  }
}
