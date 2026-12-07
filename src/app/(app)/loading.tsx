// Instant navigation feedback: shown while any (app) page renders
// server-side. Without this, taps felt frozen until the whole page
// (auth check + data loads) finished. Its existence also lets Next
// partially prefetch the app shell when links enter the viewport.
export default function Loading() {
  return (
    <section
      className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 pt-5 md:px-6 xl:max-w-5xl 2xl:max-w-6xl"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="h-8 w-2/3 animate-pulse rounded-[8px] bg-track border border-line" />
      <div className="h-4 w-1/3 animate-pulse rounded-[8px] bg-track border border-line" />
      <div className="h-36 w-full animate-pulse rounded-[12px] bg-track border border-line" />
      <div className="h-24 w-full animate-pulse rounded-[12px] bg-track border border-line" />
      <div className="h-12 w-full animate-pulse rounded-[8px] bg-track border border-line" />
    </section>
  );
}
