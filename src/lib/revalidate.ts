// Pure freshness rule for the silent foreground revalidation: a view whose
// state came from server props may refetch when it has never fetched, or
// when the last fetch is at least 30 seconds old (unit tested, no React).

/** Minimum age of the last fetch before a foreground refetch is worth it. */
export const REVALIDATE_AFTER_MS = 30_000;

export function shouldRevalidate(
  lastFetchMs: number | null,
  nowMs: number,
): boolean {
  if (lastFetchMs === null) return true;
  return nowMs - lastFetchMs >= REVALIDATE_AFTER_MS;
}
