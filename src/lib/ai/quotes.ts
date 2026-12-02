// Rubric quote verification (handover section 6): each rubric item's
// source_quote must appear in the brief after normalising whitespace,
// dashes, bullets and case. Items that fail keep their quote but get
// quote_unverified: true.

/** Normalise text for quote matching. */
export function normalizeForQuoteMatch(text: string): string {
  return text
    .toLowerCase()
    // Various dash characters -> plain hyphen.
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFE58\uFF0D]/g, "-")
    // Bullet characters and middle dots -> space.
    .replace(/[\u2022\u2023\u25AA\u25E6\u25CF\u2043\u00B7\u2219]/g, " ")
    // Smart quotes -> straight quotes.
    .replace(/[\u201C\u201D\u201E\u201F\u2033\uFF02]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u2032\uFF07]/g, "'")
    // Collapse all whitespace.
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the quote (normalised) appears in the brief (normalised). */
export function quoteAppearsInBrief(quote: string, brief: string): boolean {
  const q = normalizeForQuoteMatch(quote);
  if (!q) return false;
  return normalizeForQuoteMatch(brief).includes(q);
}

export interface RubricItem {
  criterion: string;
  weight_percent: number | null;
  source_quote: string;
}

export type RubricItemWithFlag<T extends RubricItem> = T & {
  quote_unverified?: boolean;
};

/** Flag (but keep) rubric items whose quote is not found in the brief. */
export function verifyQuotes<T extends RubricItem>(
  rubric: T[],
  brief: string,
): RubricItemWithFlag<T>[] {
  return rubric.map((item) =>
    quoteAppearsInBrief(item.source_quote, brief)
      ? { ...item }
      : { ...item, quote_unverified: true },
  );
}
