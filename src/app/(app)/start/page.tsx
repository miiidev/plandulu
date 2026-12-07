import StartDesktopSplit from "./desktop-split";

export const metadata = { title: "New brief" };

// Mobile (R5): focused flow screen with StartForm's back-chevron header.
// Desktop (D2): sidebar stays visible, unified white header strip sits above
// the 2-column workspace — "1. Assignment brief" left, "2. Check what we
// read" right (an extract-preview card until the user opts into manual
// entry; the split itself is the client component StartDesktopSplit).
export default function StartPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      {/* Desktop D2 unified header strip */}
      <header className="hidden border-b border-line bg-surface lg:block">
        <div className="px-8 py-4">
          <h1 className="text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
            New brief &amp; review
          </h1>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Paste or drop a PDF on the left · verify extracted dates &amp; steps
            on the right
          </p>
        </div>
      </header>

      <StartDesktopSplit />
    </div>
  );
}
