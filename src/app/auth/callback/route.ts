import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadTimetable } from "@/lib/storage/timetableRepo";

// OAuth callback: Supabase redirects Google back here with ?code=… .
// We exchange the code for a session cookie, then route by state:
// - no timetable row yet (first-time user) -> /timetable
// - has a timetable -> "/" (the Start screen, /start, arrives in Stage 4)
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      let hasTimetable = false;
      try {
        hasTimetable = (await loadTimetable(supabase)) !== null;
      } catch {
        hasTimetable = false; // DB hiccup: default to the timetable screen
      }
      return NextResponse.redirect(
        hasTimetable ? `${origin}/` : `${origin}/timetable`,
      );
    }
  }

  // Missing or unusable code: back to login with a friendly flag.
  return NextResponse.redirect(`${origin}/login?error=signin`);
}
