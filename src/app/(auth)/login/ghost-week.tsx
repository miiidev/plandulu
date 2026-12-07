import { Check } from "lucide-react";

// The sign-in ghost week canvas (Figma R1 / D3): a responsive miniature of
// the Week screen on the rich coastal-night showcase, with crisp Summer
// Pop pops (Jasmine, Aquamarine, Cool Sky, Tangerine) — the product itself
// is the pitch, no stock illustration. Purely decorative demo preview (the
// user is not signed in); the 4-beat loop is CSS-only (globals.css, 7.2s,
// reduced-motion falls back cleanly to the static final state).

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_START = 8;
const DAY_END = 22;
const SPAN = DAY_END - DAY_START;

/* Summer Pop hero hues used for the showcase pops. */
const POP = {
  mint: "#A9D4C1",
  leaf: "#58CC02",
  sky: "#1CB0F6",
  berry: "#9B5DE5",
} as const;

type GhostKind = "class" | "session" | "done" | "hero" | "tick";

interface GhostBlock {
  day: number;
  startH: number;
  endH: number;
  kind: GhostKind;
  label: string;
  /** Summer Pop accent for this block's left bar / fill. */
  pop: string;
}

const BLOCKS: GhostBlock[] = [
  { day: 0, startH: 9, endH: 11, kind: "class", label: "CMSK", pop: POP.mint },
  {
    day: 0,
    startH: 14,
    endH: 16.5,
    kind: "session",
    label: "Brief",
    pop: POP.sky,
  },
  {
    day: 1,
    startH: 9.2,
    endH: 11,
    kind: "tick",
    label: "Market",
    pop: POP.leaf,
  },
  {
    day: 1,
    startH: 12,
    endH: 14.2,
    kind: "class",
    label: "BEN",
    pop: POP.mint,
  },
  {
    day: 2,
    startH: 9.5,
    endH: 11.5,
    kind: "class",
    label: "CMSK",
    pop: POP.mint,
  },
  {
    day: 2,
    startH: 13.5,
    endH: 16.5,
    kind: "hero",
    label: "Research",
    pop: POP.sky,
  },
  {
    day: 3,
    startH: 10.5,
    endH: 13,
    kind: "session",
    label: "Analysis",
    pop: POP.berry,
  },
  {
    day: 3,
    startH: 15,
    endH: 17.2,
    kind: "class",
    label: "LAB",
    pop: POP.mint,
  },
  {
    day: 4,
    startH: 10,
    endH: 12.2,
    kind: "class",
    label: "BEN",
    pop: POP.mint,
  },
  {
    day: 4,
    startH: 14.5,
    endH: 17,
    kind: "session",
    label: "Outline",
    pop: POP.leaf,
  },
  {
    day: 5,
    startH: 11.5,
    endH: 14.5,
    kind: "session",
    label: "Draft",
    pop: POP.sky,
  },
];

const STAGGER: Partial<Record<GhostKind, number>> = {
  session: 0,
  tick: 1,
  hero: 3,
};

const pctY = (h: number) => `${((h - DAY_START) / SPAN) * 100}%`;
const pctH = (start: number, end: number) => `${((end - start) / SPAN) * 100}%`;

export default function GhostWeek({ compact = false }: { compact?: boolean }) {
  return (
    <div className="w-full" aria-hidden="true">
      {/* Beat 2: brief chip floating above the grid */}
      <div
        className={
          compact ? "mb-3 flex justify-center" : "mb-4 flex justify-start"
        }
      >
        <div className="signin-anim signin-brief inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 font-mono text-[11px] font-medium tabular text-white/90">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: POP.sky }}
          />
          <span>BEN 3223 Individual Report · Due 18 Dec</span>
        </div>
      </div>

      {/* Framed responsive 7-day ghost grid */}
      <div className="rounded-[12px] border border-white/10 bg-white/[0.04] p-3">
        {/* Day header row */}
        <div className="grid grid-cols-7 pb-2 text-center">
          {DAY_NAMES.map((name, i) => (
            <span
              key={name}
              className={
                i === 2
                  ? "font-mono text-[10px] font-semibold text-white"
                  : "font-mono text-[10px] font-medium text-white/50"
              }
            >
              {name}
            </span>
          ))}
        </div>

        {/* Percentage-positioned timeline body (no hardcoded pixel columns) */}
        <div
          className={
            compact
              ? "relative h-[228px] w-full overflow-hidden rounded-[8px]"
              : "relative h-[260px] w-full overflow-hidden rounded-[8px]"
          }
        >
          {/* Today (Wed) subtle highlight band */}
          <div
            className="absolute inset-y-0 rounded-md bg-white/[0.05]"
            style={{ left: `${(2 / 7) * 100}%`, width: `${(1 / 7) * 100}%` }}
          />

          {/* Horizontal hour hairlines */}
          {[10, 12, 14, 16, 18, 20].map((h) => (
            <div
              key={h}
              className="absolute inset-x-0 h-px bg-white/[0.08]"
              style={{ top: pctY(h) }}
            />
          ))}

          {/* Blocks */}
          {BLOCKS.map((b) => {
            const left = `calc(${(b.day / 7) * 100}% + 2px)`;
            const width = `calc(${(1 / 7) * 100}% - 4px)`;
            const anim =
              b.kind === "tick"
                ? "signin-anim signin-tick"
                : b.kind === "session" || b.kind === "hero"
                  ? "signin-anim signin-session"
                  : "";
            const delay =
              b.kind === "hero"
                ? { animationDelay: "0.75s" }
                : STAGGER[b.kind] !== undefined
                  ? { animationDelay: `${(STAGGER[b.kind] as number) * 0.18}s` }
                  : undefined;

            if (b.kind === "hero") {
              return (
                <div
                  key={`${b.kind}-${b.day}-${b.label}`}
                  className={`${anim} absolute overflow-hidden rounded-[6px] px-1.5 py-1`}
                  style={{
                    left,
                    width,
                    top: pctY(b.startH),
                    height: pctH(b.startH, b.endH),
                    backgroundColor: POP.sky,
                    ...(delay ?? {}),
                  }}
                >
                  <span className="block truncate text-[9.5px] font-semibold text-[#16211D]">
                    {b.label}
                  </span>
                  <span className="block truncate font-mono text-[8px] tabular text-[#16211D]/70">
                    2–4 pm
                  </span>
                </div>
              );
            }

            if (b.kind === "class") {
              return (
                <div
                  key={`${b.kind}-${b.day}-${b.label}`}
                  className="absolute overflow-hidden rounded-[10px] px-1.5 py-1"
                  style={{
                    left,
                    width,
                    top: pctY(b.startH),
                    height: pctH(b.startH, b.endH),
                    backgroundColor: POP.mint,
                  }}
                >
                  <span className="block truncate text-[9px] font-medium text-[#16211D]">
                    {b.label}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={`${b.kind}-${b.day}-${b.label}`}
                className={`${anim} absolute overflow-hidden rounded-[6px] border border-white/15 bg-white/[0.14] px-1.5 py-1`}
                style={{
                  left,
                  width,
                  top: pctY(b.startH),
                  height: pctH(b.startH, b.endH),
                  borderLeft: `3px solid ${b.pop}`,
                  ...(delay ?? {}),
                }}
              >
                <span className="block truncate text-[9px] font-medium text-white/90">
                  {b.label}
                </span>
                {b.kind === "tick" ? (
                  <span className="signin-anim signin-check absolute right-1 top-1 flex h-3 w-3 items-center justify-center rounded-full bg-white text-[#16211D]">
                    <Check size={8} strokeWidth={3} />
                  </span>
                ) : null}
              </div>
            );
          })}

          {/* Crisp Cool Sky now-line */}
          <div
            className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
            style={{ top: pctY(13.1) }}
          >
            <span
              className="-ml-0.5 h-2 w-2 rounded-full"
              style={{ backgroundColor: POP.sky }}
            />
            <span
              className="h-[1.5px] flex-1"
              style={{ backgroundColor: `${POP.sky}CC` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
