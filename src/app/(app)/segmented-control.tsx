"use client";

import { cn } from "@/lib/cn";

// Sliding segmented control (Phase 2.3, motion pass): an equal-width
// option grid with an absolute GPU-transform sliding indicator. Zero
// external dependencies, fully accessible (role="group" + aria-pressed
// per option), touch-action: manipulation. Used for the Week 7d|3d
// switch, the Timetable List|Grid skin toggle and the Settings
// buffer / focus-cadence / density selectors.

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export default function SegmentedControl<T extends string>(props: {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  /** "sm" (32px) for compact toolbars, "md" (44px) for forms. */
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  const {
    options,
    value,
    onChange,
    ariaLabel,
    className,
    size = "md",
    disabled = false,
  } = props;
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "relative grid shrink-0 touch-manipulation rounded-[12px] border-2 border-line bg-background p-1",
        size === "sm" ? "h-9" : "h-11",
        disabled && "opacity-50",
        className,
      )}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(36px, 1fr))`,
      }}
    >
      {/* Sliding active indicator — transform only, 200ms ease-move. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-1 left-1 rounded-[8px] bg-primary transition-transform duration-200 ease-[cubic-bezier(0.25,1,0.5,1)]"
        style={{
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            disabled={disabled}
            className={cn(
              "relative z-10 flex min-w-[36px] items-center justify-center whitespace-nowrap rounded-[8px] px-2.5 font-bold transition-colors duration-[150ms]",
              size === "sm" ? "text-[11px]" : "text-xs",
              active
                ? "text-white"
                : "text-muted hover:text-deep-navy disabled:hover:text-muted",
              size === "md" && "h-full",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
