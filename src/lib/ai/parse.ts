// Tolerant parsing of the model's text output (handover section 6):
// - strip ``` code fences
// - if there is extra text, take the text from the first "{" to the last "}"
// The answer is choices[0].message.content; parseModelOutput turns that
// string into a parsed value (or null when there is no usable JSON).

/** Extract the likely JSON substring from a model reply. */
export function extractJson(raw: string): string | null {
  if (!raw) return null;
  let text = raw.trim();

  // ```json ... ``` or ``` ... ```
  const fence = text.match(/^```[a-zA-Z]*\s*([\s\S]*?)\s*```$/);
  if (fence) text = fence[1].trim();

  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) return null;
  return text.slice(first, last + 1);
}

/** Parse the model output; null when empty, truncated or not JSON. */
export function parseModelOutput(raw: string): unknown {
  const json = extractJson(raw);
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
