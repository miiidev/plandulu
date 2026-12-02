// Zod schema for the AI model's JSON output (handover section 6).
//
// The model is asked for strict JSON, but this schema is deliberately
// LENIENT in exactly the ways the handover allows:
// - numeric strings are coerced for `order`, `est_hours`, `weight_percent`
// - a numeric `word_count` is converted to a string
// - nullable fields may be missing (treated as null)
// Everything else stays strict: dates must be YYYY-MM-DD, times HH:MM,
// est_hours must be positive, titles/criteria/quotes must exist.
//
// NOTE (Zod 4): `.nullish()` must wrap the union BEFORE `.transform()` —
// a bare `z.union([...z.undefined()]).transform()` marks the object key
// as required, which would reject honestly-missing fields.

import { z } from "zod";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: "Expected YYYY-MM-DD",
});
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, {
  message: "Expected HH:MM (24-hour)",
});

/** number | "3" | null | missing -> number | null (NaN rejected). */
const lenientNullableNumber = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((v) => (v == null ? null : Number(v)))
  .refine((v) => v === null || Number.isFinite(v), {
    message: "Expected a number",
  });

/** number | "3" -> number (required key; NaN rejected). */
const lenientNumber = z
  .union([z.number(), z.string()])
  .transform((v) => Number(v))
  .refine((v) => Number.isFinite(v), { message: "Expected a number" });

/** est_hours: coerced and must be > 0 (required key). */
const positiveHours = z
  .union([z.number(), z.string()])
  .transform((v) => Number(v))
  .refine((v) => Number.isFinite(v) && v > 0, {
    message: "est_hours must be a positive number",
  });

/** Missing/null booleans default to false. */
const lenientBoolean = z
  .boolean()
  .nullish()
  .transform((v) => v ?? false);

/** string | null | missing -> string | null. */
const nullableString = z
  .string()
  .nullish()
  .transform((v) => v ?? null);

/** word_count: a numeric value is converted to a string. */
const wordCount = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((v) => {
    if (v == null) return null;
    return typeof v === "number" ? String(v) : v;
  });

export const aiPlanSchema = z.object({
  title: z.string().min(1).max(300),
  deliverables: z
    .array(
      z.object({
        name: z.string().min(1).max(300),
        due_date: ymd.nullish().transform((v) => v ?? null),
        due_time: time.nullish().transform((v) => v ?? null),
        due_date_assumed: lenientBoolean,
        weight_percent: lenientNullableNumber,
      }),
    )
    .default([]),
  format_requirements: z
    .object({
      word_count: wordCount,
      citation_style: nullableString,
      other: nullableString,
    })
    .default({ word_count: null, citation_style: null, other: null }),
  rubric: z
    .array(
      z.object({
        criterion: z.string().min(1),
        weight_percent: lenientNullableNumber,
        source_quote: z.string(),
      }),
    )
    .default([]),
  steps: z
    .array(
      z.object({
        order: lenientNumber,
        title: z.string().min(1).max(300),
        est_hours: positiveHours,
        linked_criterion: nullableString,
        deliverable: nullableString,
        uncertain: lenientBoolean,
      }),
    )
    .min(1),
  warnings: z.array(z.string()).default([]),
});

/** The validated AI output (after the lenient transforms above). */
export type AiPlan = z.infer<typeof aiPlanSchema>;
