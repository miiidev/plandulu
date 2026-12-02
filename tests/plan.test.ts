import { describe, expect, it } from "vitest";
import { generatePlan, userMessage, type AiConfig } from "@/lib/ai/plan";
import { SYSTEM_PROMPT } from "@/lib/ai/systemPrompt";

// A minimal valid AI JSON answer.
const okPlanJson = JSON.stringify({
  title: "Report",
  deliverables: [
    { name: "Report", due_date: "2026-12-18", due_time: null, due_date_assumed: false, weight_percent: 100 },
  ],
  format_requirements: { word_count: null, citation_style: null, other: null },
  rubric: [],
  steps: [
    { order: 1, title: "Collect sources", est_hours: 2, linked_criterion: null, deliverable: "Report", uncertain: false },
  ],
  warnings: [],
});

interface Recorded {
  url: string;
  body: Record<string, unknown>;
}

/** fetch mock: pops queued responses, records request bodies. */
function mockFetch(responses: Response[]) {
  const calls: Recorded[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url: String(url), body });
    const response = responses.shift();
    if (!response) throw new Error("mock exhausted");
    return response;
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const ok = (content: string) =>
  new Response(
    JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }),
    { status: 200 },
  );
const status = (code: number) => new Response("{}", { status: code });
const truncated = () =>
  new Response(
    JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "length" }] }),
    { status: 200 },
  );

const config: AiConfig = {
  apiKey: "test-key",
  baseUrl: "https://openrouter.test/v1",
  model: "primary-model",
  fallbackModel: "fallback-model",
  denyTraining: false,
};

const fastSleep = () => Promise.resolve();

describe("userMessage", () => {
  it("formats the Today line and appends the brief", () => {
    const message = userMessage("Please read this brief.", "2026-12-02");
    expect(message).toBe(
      "Today is 2 December 2026 (Wednesday).\n\nPlease read this brief.",
    );
  });
});

describe("generatePlan with mocked fetch", () => {
  it("succeeds on the primary model", async () => {
    const { calls, fetchImpl } = mockFetch([ok(okPlanJson)]);
    const result = await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.model).toBe("primary-model");
      expect(result.plan.steps[0].title).toBe("Collect sources");
    }
    expect(calls).toHaveLength(1);
    expect(calls[0].body.model).toBe("primary-model");
    expect(calls[0].body.response_format).toEqual({ type: "json_object" });
    expect((calls[0].body.provider as Record<string, unknown>).require_parameters).toBe(true);
  });

  it("uses the system prompt as the first message", async () => {
    const { calls, fetchImpl } = mockFetch([ok(okPlanJson)]);
    await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    const messages = calls[0].body.messages as Array<{ role: string; content: string }>;
    expect(messages[0]).toEqual({ role: "system", content: SYSTEM_PROMPT });
    expect(messages[1].content).toContain("Today is 2 December 2026");
  });

  it("retries without response_format after a 400", async () => {
    const { calls, fetchImpl } = mockFetch([status(400), ok(okPlanJson)]);
    const result = await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1].body.response_format).toBeUndefined();
    expect((calls[1].body.provider as Record<string, unknown>).require_parameters).toBeUndefined();
    expect((calls[1].body.provider as Record<string, unknown>).data_collection).toBeUndefined();
  });

  it("retries after a single 429", async () => {
    const { calls, fetchImpl } = mockFetch([status(429), ok(okPlanJson)]);
    const result = await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(2);
    // Same request shape on the retry (json mode preserved).
    expect(calls[1].body.response_format).toEqual({ type: "json_object" });
  });

  it("falls back to the fallback model when the primary fails", async () => {
    const { calls, fetchImpl } = mockFetch([status(401), ok(okPlanJson)]);
    const result = await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.model).toBe("fallback-model");
    expect(calls).toHaveLength(2);
    expect(calls[1].body.model).toBe("fallback-model");
  });

  it("falls back when the primary returns invalid JSON", async () => {
    const { fetchImpl } = mockFetch([
      ok("Sorry, I can't produce that."),
      ok(okPlanJson),
    ]);
    const result = await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.model).toBe("fallback-model");
  });

  it("fails with ai_failed when all attempts fail", async () => {
    const { fetchImpl } = mockFetch([status(401), status(401)]);
    const result = await generatePlan({
      config,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result).toEqual({ ok: false, error: "ai_failed" });
  });

  it("fails when there is no fallback and the primary fails", async () => {
    const { fetchImpl } = mockFetch([status(500), status(500), status(500), status(500)]);
    const result = await generatePlan({
      config: { ...config, fallbackModel: undefined },
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result).toEqual({ ok: false, error: "ai_failed" });
  });

  it("treats empty content with finish_reason length as a failure", async () => {
    const { fetchImpl } = mockFetch([truncated()]);
    const noFallback = { ...config, fallbackModel: undefined };
    const result = await generatePlan({
      config: noFallback,
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result).toEqual({ ok: false, error: "ai_failed" });
  });

  it("adds data_collection deny when denyTraining is set", async () => {
    const { calls, fetchImpl } = mockFetch([ok(okPlanJson)]);
    await generatePlan({
      config: { ...config, denyTraining: true },
      brief: "A".repeat(300),
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    const provider = calls[0].body.provider as Record<string, unknown>;
    expect(provider.data_collection).toBe("deny");
    expect(provider.require_parameters).toBe(true);
  });

  it("verifies rubric quotes against the brief", async () => {
    const planJson = JSON.stringify({
      ...JSON.parse(okPlanJson),
      rubric: [
        { criterion: "A", weight_percent: null, source_quote: "Choose ONE company from the list" },
        { criterion: "B", weight_percent: null, source_quote: "Give a ten minute presentation" },
      ],
    });
    const { fetchImpl } = mockFetch([ok(planJson)]);
    const result = await generatePlan({
      config,
      brief:
        "Individual assignment. Choose ONE company from the list below. Due Friday.",
      today: "2026-12-02",
      options: { fetchImpl, sleep: fastSleep },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.rubric[0].quote_unverified).toBeUndefined();
      expect(result.plan.rubric[1].quote_unverified).toBe(true);
    }
  });
});
