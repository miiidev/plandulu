// Session-refresh proxy (Next.js 16 renamed "middleware" to "proxy").
// Runs before protected routes render and keeps the Supabase auth cookies
// fresh, so Server Components never see an expired session.
//
// NOTE: this file does NOT decide who is allowed in. Page protection lives in
// src/app/(app)/layout.tsx and API-route protection lives in each route —
// both verify the user with supabase.auth.getUser().
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // The response we eventually return. setAll may replace it so refreshed
  // cookies are carried to the browser.
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          // Forward refreshed cookies to downstream handlers in this request…
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          // …and to the browser on the response.
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Keeps the session fresh. getClaims() verifies the JWT signature
  // locally against cached JWKS instead of making a network round trip to
  // the Auth server on every navigation (getUser() always did), and still
  // triggers a cookie refresh when the session is expired — same security,
  // much faster. (Supabase SSR's documented middleware optimization.)
  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: [
    // Run on everything except static assets and metadata files.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|manifest.webmanifest|apple-touch-icon.png|icon-192.png|icon-512.png).*)",
  ],
};
