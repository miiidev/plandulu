// Instant navigation feedback: shown while any (app) page renders
// server-side. Without this, taps felt frozen until the whole page
// (auth check + data loads) finished. Its existence also lets Next
// partially prefetch the app shell when links enter the viewport.
export default function Loading() {
  return (
    <section
      className="flex flex-col gap-4"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="h-8 w-2/3 animate-pulse rounded-xl bg-zinc-200" />
      <div className="h-4 w-1/3 animate-pulse rounded-lg bg-zinc-200" />
      <div className="h-36 w-full animate-pulse rounded-2xl bg-zinc-200" />
      <div className="h-24 w-full animate-pulse rounded-2xl bg-zinc-200" />
      <div className="h-12 w-full animate-pulse rounded-xl bg-zinc-200" />
    </section>
  );
}
