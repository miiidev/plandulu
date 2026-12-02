import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// OAuth callback: Supabase redirects Google back here with ?code=… .
// We exchange the code for a session cookie, then go to the app home.
// Final routing to /start vs /timetable is decided in a later stage.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}/`);
    }
  }

  // Missing or unusable code: back to login with a friendly flag.
  return NextResponse.redirect(`${origin}/login?error=signin`);
}
