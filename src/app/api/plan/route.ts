// POST /api/plan — read an assignment brief with the AI (OpenRouter only)
// and return the structured plan JSON (handover section 6).
//
// Steps: verify the user -> validate the input -> daily limit check ->
// insert one ai_usage row -> call the AI (plan.ts) -> return the plan.
//
// Never: log the brief or model output, return raw provider errors or keys,
// or call any AI provider other than OpenRouter.

import { NextResponse } from "next/server";
import { z } from "zod";
import { generatePlan } from "@/lib/ai/plan";
import { isValidYMD } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

// The AI call can take up to about 55 s; Vercel's Hobby plan allows 60 s.
export const maxDuration = 60;

const bodySchema = z.object({
  brief: z.string().min(200).max(12_000),
  today: z.string().refine(isValidYMD, { message: "today must be a valid date" }),
});

function invalid(message: string) {
  return NextResponse.json({ error: "invalid", message }, { status: 400 });
}

function aiFailed() {
  return NextResponse.json(
    { error: "ai_failed", fallback: "manual" },
    { status: 502 },
  );
}

export async function POST(request: Request) {
  // 1. Verify the user with the server client (never trust a cookie alone).
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  // 2. Validate the input.
  let raw: unknown = null;
  try {
    raw = await request.json();
  } catch {
    return invalid("The request body must be JSON.");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    const brief = (raw as { brief?: unknown } | null)?.brief;
    if (typeof brief !== "string" || brief.length < 200 || brief.length > 12_000) {
      return invalid("The brief must be between 200 and 12,000 characters.");
    }
    return invalid("today must be a valid date (YYYY-MM-DD).");
  }

  // 3. Daily limit: this user's ai_usage rows in the last 24 hours,
  //    counted with the user's own session (no service key anywhere).
  const limit = Number(process.env.AI_DAILY_LIMIT_PER_USER ?? "10") || 10;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  if ((count ?? 0) >= limit) {
    return NextResponse.json(
      { error: "limit", fallback: "manual" },
      { status: 429 },
    );
  }

  // 4. Provider config (server-only environment variables).
  const apiKey = process.env.OPENROUTER_API_KEY ?? "";
  const baseUrl =
    process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
  const model =
    process.env.OPENROUTER_MODEL || "baidu/ernie-5.5-flash-preview:free";
  // Free fallback used whenever the primary model fails (rate limits,
  // downtime, unparsable/truncated JSON): a strong general instruct model
  // on OpenRouter's free tier. Env override keeps it configurable.
  const fallbackModel =
    process.env.OPENROUTER_FALLBACK_MODEL ||
    "meta-llama/llama-3.3-70b-instruct:free";
  const denyTraining = process.env.OPENROUTER_DENY_TRAINING === "true";

  if (!apiKey) {
    // AI disabled: the client offers manual mode.
    return aiFailed();
  }

  // 5. One usage row for every request that reaches the provider. The
  //    ai_usage table has no update/delete policy, so users cannot reset
  //    this counter.
  await supabase.from("ai_usage").insert({ model });

  // 6. Generate.
  const result = await generatePlan({
    config: { apiKey, baseUrl, model, fallbackModel, denyTraining },
    brief: parsed.data.brief,
    today: parsed.data.today,
  });

  if (!result.ok) {
    return aiFailed();
  }

  // 7. Success — only validated data, the provider id and the model id.
  return NextResponse.json({
    plan: result.plan,
    provider: "openrouter",
    model: result.model,
  });
}
