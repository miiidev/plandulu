// OpenRouter chat completion call for ONE model, with the handover's retry
// ladder (section 6):
// - POST {baseUrl}/chat/completions with Authorization: Bearer <key>
// - temperature 0.2, max_tokens 16000, response_format json_object,
//   provider.require_parameters true; data_collection "deny" when configured
// - HTTP 400/404/422 with response_format: retry once WITHOUT
//   response_format and require_parameters (keep data_collection)
// - HTTP 429/5xx: wait ~8 s then ~16 s, at most two retries while time
//   remains
// - every call runs through an AbortController; the whole request stays
//   inside the deadline (default 55 s)
// - HTTP 200 with empty content or finish_reason "length" is a failure
//   (same-model retries do NOT happen for that; the caller may try the
//   fallback model)

export interface OpenRouterCall {
  apiKey: string;
  baseUrl: string;
  model: string;
  denyTraining: boolean;
  system: string;
  user: string;
}

export type ModelCallResult =
  | { ok: true; content: string }
  | { ok: false; reason: "http-error" | "rate-limit" | "timeout" | "bad-content" };

export interface CallOptions {
  fetchImpl?: typeof fetch;
  /** Injectable sleep so tests do not really wait 8/16 s. */
  sleep?: (ms: number) => Promise<void>;
  /** Overall deadline in milliseconds (default 55 s). */
  totalTimeoutMs?: number;
}

const RETRY_DELAYS_MS = [8_000, 16_000];

function buildBody(call: OpenRouterCall, mode: "json" | "plain") {
  const provider: Record<string, unknown> = {};
  if (mode === "json") provider.require_parameters = true;
  if (call.denyTraining) provider.data_collection = "deny";

  const body: Record<string, unknown> = {
    model: call.model,
    messages: [
      { role: "system", content: call.system },
      { role: "user", content: call.user },
    ],
    temperature: 0.2,
    max_tokens: 16_000,
    provider,
  };
  if (mode === "json") body.response_format = { type: "json_object" };
  return body;
}

/** Call one model with the full retry ladder. Never throws. */
export async function callModel(
  call: OpenRouterCall,
  options: CallOptions = {},
): Promise<ModelCallResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const deadline = Date.now() + (options.totalTimeoutMs ?? 55_000);

  let mode: "json" | "plain" = "json";
  let modeRetried = false;
  let retryIndex = 0;

  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return { ok: false, reason: "timeout" };

    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), remaining);

    let response: Response;
    try {
      response = await fetchImpl(`${call.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${call.apiKey}`,
        },
        body: JSON.stringify(buildBody(call, mode)),
        signal: controller.signal,
      });
    } catch {
      clearTimeout(abortTimer);
      // Network error / abort: the deadline logic above governs retries.
      return { ok: false, reason: "timeout" };
    }
    clearTimeout(abortTimer);

    if (response.status === 200) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        return { ok: false, reason: "bad-content" };
      }
      const choice = (body as { choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }> })
        .choices?.[0];
      const content =
        typeof choice?.message?.content === "string" ? choice.message.content : "";
      // Empty content or truncation is a failure (no same-model retry;
      // the caller may try the fallback model).
      if (content && choice?.finish_reason !== "length") {
        return { ok: true, content };
      }
      return { ok: false, reason: "bad-content" };
    }

    // 400/404/422 with response_format: one immediate retry without it.
    if (
      (response.status === 400 || response.status === 404 || response.status === 422) &&
      mode === "json" &&
      !modeRetried
    ) {
      mode = "plain";
      modeRetried = true;
      continue;
    }

    // 429/5xx: wait ~8 s, then ~16 s, at most twice, while time remains.
    if ((response.status === 429 || response.status >= 500) && retryIndex < RETRY_DELAYS_MS.length) {
      const delay = RETRY_DELAYS_MS[retryIndex];
      retryIndex += 1;
      if (deadline - Date.now() > delay) {
        await sleep(delay);
        continue;
      }
      return { ok: false, reason: "rate-limit" };
    }

    return { ok: false, reason: "http-error" };
  }
}
