import Link from "next/link";

// Branded 404 (Pandan tactile flat): renders inside the root layout (fonts +
// tokens) but outside the auth-gated (app) shell, so it works signed in or
// not. Mobile-first, one calm action back to Now.
export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-[16px] border-2 border-line bg-surface p-6 text-center">
        {/* Logo mark (inline copy of public/plandulu-logo.svg) */}
        <svg
          viewBox="0 0 512 512"
          className="h-16 w-16"
          role="img"
          aria-label="PlanDulu"
        >
          <rect width="512" height="512" rx="112" fill="#084D3B" />
          <rect width="512" height="488" rx="112" fill="#0E6B53" />
          <g
            fill="none"
            stroke-width="56"
            stroke-linecap="round"
            transform="translate(0 12)"
            stroke="#084D3B"
          >
            <circle cx="256" cy="244" r="88" />
            <line x1="168" y1="244" x2="168" y2="400" />
            <line x1="344" y1="244" x2="344" y2="88" />
          </g>
          <g fill="none" stroke-width="56" stroke-linecap="round">
            <circle cx="256" cy="244" r="88" stroke="#FFFFFF" />
            <line x1="168" y1="244" x2="168" y2="400" stroke="#FFFFFF" />
            <line x1="344" y1="244" x2="344" y2="88" stroke="#FFFFFF" />
          </g>
          <g stroke="#BFE3D3" stroke-width="18" stroke-linecap="round">
            <line x1="256" y1="244" x2="256" y2="204" />
            <line x1="256" y1="244" x2="286" y2="244" />
          </g>
        </svg>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[20px] leading-6 font-extrabold tracking-[-0.015em] text-deep-navy">
            That page slipped out of the plan
          </h1>
          <p className="text-[13px] leading-5 text-muted">
            The link may be old, or the page was moved. Your plans and
            timetable are safe.
          </p>
        </div>
        <Link
          href="/"
          className="flex h-12 w-full items-center justify-center btn-pandan text-[14px]"
        >
          Back to Now
        </Link>
      </div>
    </main>
  );
}
