// AI plan generation orchestrator (handover section 6).
//
// Pipeline per model (primary, then the fallback when configured and time
// remains): call OpenRouter -> parse tolerantly -> validate with Zod ->
// verify rubric quotes against the brief. A failure at ANY step (provider
// error, timeout, unparsable JSON, validation failure, empty/truncated
// content) moves on to the fallback model; if everything fails the result
// is ai_failed.
//
// The brief and the model output are NEVER logged and never appear in
// error results — failures are reported as opaque codes only.

import { format, parseISO } from "date-fns";
import { parseModelOutput } from "./parse";
import { verifyQuotes } from "./quotes";
import { callModel, type CallOptions } from "./providers";
import { aiPlanSchema, type AiPlan } from "./schema";
import { SYSTEM_PROMPT } from "./systemPrompt";

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  fallbackModel?: string;
  denyTraining: boolean;
}

/** AI output with rubric items possibly flagged quote_unverified. */
export type PlanFromAi = Omit<AiPlan, "rubric"> & {
  rubric: Array<AiPlan["rubric"][number] & { quote_unverified?: boolean }>;
};

export type GenerateResult =
  | { ok: true; plan: PlanFromAi; model: string }
  | { ok: false; error: "ai_failed" };

/** "Today is 2 December 2026 (Wednesday)." + blank line + the brief. */
export function userMessage(brief: string, today: string): string {
  const date = parseISO(today);
  const day = format(date, "d MMMM yyyy");
  const weekday = format(date, "EEEE");
  return `Today is ${day} (${weekday}).\n\n${brief}`;
}

export async function generatePlan(input: {
  config: AiConfig;
  brief: string;
  /** YYYY-MM-DD */
  today: string;
  options?: CallOptions;
}): Promise<GenerateResult> {
  const user = userMessage(input.brief, input.today);
  const models = [input.config.model, input.config.fallbackModel].filter(
    (m): m is string => Boolean(m),
  );

  for (const model of models) {
    const call = await callModel(
      {
        apiKey: input.config.apiKey,
        baseUrl: input.config.baseUrl,
        model,
        denyTraining: input.config.denyTraining,
        system: SYSTEM_PROMPT,
        user,
      },
      input.options,
    );
    if (!call.ok) continue;

    const parsed = parseModelOutput(call.content);
    if (parsed === null) continue;

    const validated = aiPlanSchema.safeParse(parsed);
    if (!validated.success) continue;

    return {
      ok: true,
      plan: {
        ...validated.data,
        rubric: verifyQuotes(validated.data.rubric, input.brief),
      },
      model,
    };
  }

  return { ok: false, error: "ai_failed" };
}
