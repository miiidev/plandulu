// Per-navigation entrance: template.tsx re-mounts on every route change
// (the Next.js-sanctioned way to run an enter animation per navigation),
// while the (app) layout above it — auth guard, shell, plans fetch —
// persists. The wrapper plays pd-page-in: one 160ms fade + 4px rise, quick
// enough to read as a "set-down" rather than a page-load sequence.
// Same-segment navigations (e.g. /plan?id=… -> /plan?id=…) do not remount,
// so in-page state and scroll survive. Gated by prefers-reduced-motion and
// the Settings animations toggle in globals.css.
export default function AppTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="pd-page-in">{children}</div>;
}
