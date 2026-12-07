import { cache } from "react";
import { createClient } from "./server";
import type { User } from "@supabase/supabase-js";

/**
 * Per-request cached auth verification (Stage C): React's cache() dedupes
 * this call across Server Components in the same HTTP request, so the
 * (app) layout and child pages share ONE supabase.auth.getUser() round
 * trip instead of calling it twice. The security boundary is unchanged:
 * this is still a real server-side getUser(), never a cookie read.
 */
export const getVerifiedUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});
