"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Check,
  Clock3,
  ListChecks,
  Play,
  RotateCcw,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  COURSE_COLOR_KEYS,
  COURSE_COLORS,
  getCourseColor,
} from "@/lib/courseColors";
import { formatHhmm, formatYMD } from "@/lib/dates";
import { computeFlipTransform, type RectLike } from "@/lib/flipOrigin";
import { formatGapMinutes, type TimelineBlock } from "@/lib/nowView";
import type { CourseColorKey } from "@/lib/schedule/types";
import { useModalDismiss } from "@/lib/useModalDismiss";

export interface SelectedGridItem {
  block: TimelineBlock;
  date: string;
  dayName: string;
  originRect: RectLike | null;
}

export interface SelectedSessionMeta {
  planTitle: string;
  courseLabel: string;
  deliverableId: string | null;
  deliverableName: string | null;
  weightPercent: number | null;
  dueDate: string | null;
  stepEstHours: number | null;
  remainingBlocks: number;
}

/**
 * 2.2: per-course customization offered inside the modal for study
 * sessions. `shortLabel` "" means "no custom nickname". Saving is
 * optimistic on the owning plan (the parent owns the write path).
 */
export interface CourseCustomize {
  color: CourseColorKey;
  shortLabel: string;
  onSave: (patch: { color?: CourseColorKey; shortLabel?: string }) => void;
}

/**
 * Subject color customization for fixed classes (Pandan pass): the
 * explicit color for this subject name (undefined = auto), saved to the
 * timetable for every class with the same name.
 */
export interface ClassCustomize {
  color: CourseColorKey | undefined;
  onSave: (color: CourseColorKey | null) => void;
}

const OPEN_MS = 240;
const CLOSE_MS = 170;
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function ScheduleItemModal(props: {
  item: SelectedGridItem | null;
  meta: SelectedSessionMeta | null;
  busy: boolean;
  onClose: () => void;
  onToggleDone: (block: TimelineBlock) => void;
  onMove: (block: TimelineBlock) => void;
  onStartFocus: (block: TimelineBlock) => void;
  onOpenSteps?: () => void;
  courseCustomize?: CourseCustomize | null;
  classCustomize?: ClassCustomize | null;
}) {
  const {
    item,
    meta,
    busy,
    onClose,
    onToggleDone,
    onMove,
    onStartFocus,
    onOpenSteps,
    courseCustomize,
    classCustomize,
  } = props;

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flipRef = useRef({ dx: 0, dy: 12, scale: 0.94 });
  // 2.2: short-label draft (null = following the saved value).
  const [labelDraft, setLabelDraft] = useState<string | null>(null);
  // 2.4: the "Customize course" disclosure (glides via .pd-collapse).
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const itemKey = item
    ? `${item.block.kind}-${item.block.planId ?? ""}-${item.block.id}-${item.date}`
    : null;

  // Reset the draft + disclosure whenever a different block is opened
  // (async to keep React's render cascade rules happy).
  useEffect(() => {
    void Promise.resolve().then(() => {
      setLabelDraft(null);
      setCustomizeOpen(false);
    });
  }, [itemKey]);

  /** Commit the short-label draft (blur / Enter / Save). */
  const commitLabel = useCallback(() => {
    if (!courseCustomize || labelDraft === null) return;
    const next = labelDraft.trim().slice(0, 16);
    setLabelDraft(null);
    if (next === courseCustomize.shortLabel.trim()) return;
    courseCustomize.onSave({ shortLabel: next });
  }, [courseCustomize, labelDraft]);

  // Clear any pending close timer on unmount
  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Animate smoothly back toward the clicked calendar tile, then unmount.
  const requestClose = useCallback(
    (afterClose?: () => void) => {
      if (closingRef.current) return;
      closingRef.current = true;
      const reduced = prefersReducedMotion();
      const backdrop = backdropRef.current;
      const card = cardRef.current;

      if (reduced || !card || !backdrop) {
        onClose();
        afterClose?.();
        return;
      }

      const { dx, dy, scale } = flipRef.current;
      backdrop.style.transition = `opacity ${CLOSE_MS}ms ${EASE_OUT}`;
      backdrop.style.opacity = "0";

      card.style.willChange = "transform, opacity";
      card.style.transition = `transform ${CLOSE_MS}ms ${EASE_OUT}, opacity ${CLOSE_MS}ms ${EASE_OUT}`;
      card.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      card.style.opacity = "0";

      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
        afterClose?.();
      }, CLOSE_MS);
    },
    [onClose],
  );

  // 1.6: the back gesture runs the same exit animation as the close button
  // (a following sheet opened from here stacks its own history entry).
  useModalDismiss(item !== null, () => requestClose());

  // FLIP entry animation: synchronously position card over the clicked tile
  // before first paint, then expand cleanly to center on the next frame.
  useLayoutEffect(() => {
    if (!item || !itemKey) return;
    closingRef.current = false;
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    const card = cardRef.current;
    const backdrop = backdropRef.current;
    if (!card || !backdrop) return;

    const reduced = prefersReducedMotion();
    const targetRect = card.getBoundingClientRect();
    const flip = computeFlipTransform(item.originRect, {
      left: targetRect.left,
      top: targetRect.top,
      width: targetRect.width,
      height: targetRect.height,
    });
    flipRef.current = flip;

    if (reduced) {
      backdrop.style.transition = "opacity 120ms ease-out";
      backdrop.style.opacity = "1";
      card.style.transition = "opacity 120ms ease-out";
      card.style.transform = "translate3d(0, 0, 0) scale(1)";
      card.style.opacity = "1";
      closeBtnRef.current?.focus({ preventScroll: true });
      return;
    }

    // Initial inverted state (no transition)
    backdrop.style.transition = "none";
    backdrop.style.opacity = "0";
    card.style.transition = "none";
    card.style.willChange = "transform, opacity";
    card.style.transform = `translate3d(${flip.dx}px, ${flip.dy}px, 0) scale(${flip.scale})`;
    card.style.opacity = "0.2";

    // Commit initial frame before starting GPU transition
    void card.offsetHeight;

    const raf = requestAnimationFrame(() => {
      backdrop.style.transition = `opacity ${OPEN_MS}ms ${EASE_OUT}`;
      backdrop.style.opacity = "1";
      card.style.transition = `transform ${OPEN_MS}ms ${EASE_OUT}, opacity ${OPEN_MS}ms ${EASE_OUT}`;
      card.style.transform = "translate3d(0, 0, 0) scale(1)";
      card.style.opacity = "1";
    });

    const settle = setTimeout(() => {
      card.style.willChange = "auto";
    }, OPEN_MS + 40);

    closeBtnRef.current?.focus({ preventScroll: true });

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
    };
  }, [item, itemKey]);

  // Escape key & body scroll lock while open
  useEffect(() => {
    if (!item) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [item, requestClose]);

  if (!item) return null;

  const { block: b, date, dayName } = item;
  const durationMin = Math.max(0, b.endMin - b.startMin);
  const isSessionLike =
    b.kind === "session" || b.kind === "hero" || b.kind === "done";
  const isDone = b.kind === "done";
  const isHero = b.kind === "hero";
  const isClass = b.kind === "class";
  const isBusy = b.kind === "busy";
  const token = getCourseColor(b.courseColor as CourseColorKey | undefined);

  // The 4px top strip uses the exact Summer Pop `bar` hex for study
  // sessions; hero/class/busy use their structural tokens.
  const headerAccent = isHero
    ? "var(--primary)"
    : isClass
      ? b.courseColor
        ? token.bar
        : "var(--class)"
      : isBusy
        ? "var(--stroke)"
        : token.bar;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-item-modal-title"
    >
      {/* Dim scrim — flat coastal tint, paired timing with the card */}
      <div
        ref={backdropRef}
        onClick={() => requestClose()}
        className="fixed inset-0 bg-[#101724]/42"
        style={{ opacity: 0 }}
        aria-hidden="true"
      />

      {/* Enlarged detail card — strictly flat: surface + 1px hairline */}
      <div
        ref={cardRef}
        className="relative z-10 flex w-full max-w-[420px] flex-col overflow-hidden rounded-[18px] border-2 border-line bg-surface"
        style={{ opacity: 0, transformOrigin: "center center" }}
      >
        {/* 4px top identity strip matching the clicked tile */}
        <div
          className="h-1 w-full shrink-0"
          style={{ backgroundColor: headerAccent }}
          aria-hidden="true"
        />

        <div className="p-5">
          {/* Top badge row + close */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {isHero ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-white">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: token.surface }}
                    aria-hidden="true"
                  />
                  Next up
                </span>
              ) : isDone ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-track px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                  <Check size={11} strokeWidth={2.5} aria-hidden />
                  Completed
                </span>
              ) : isClass ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-class-lip bg-class px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-deep-navy"
                  style={
                    b.courseColor
                      ? {
                          backgroundColor: token.surface,
                          borderColor: token.border,
                          color: token.accent,
                        }
                      : undefined
                  }
                >
                  Fixed class
                </span>
              ) : isBusy ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-track px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                  Busy block
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider"
                  style={{
                    backgroundColor: token.surface,
                    borderColor: token.border,
                    color: token.accent,
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: token.bar }}
                    aria-hidden="true"
                  />
                  {meta?.courseLabel ?? b.courseTag ?? "Study session"}
                </span>
              )}

              {isSessionLike &&
              (isHero || isDone) &&
              (meta?.courseLabel ?? b.courseTag) ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold"
                  style={{
                    backgroundColor: token.surface,
                    borderColor: token.border,
                    color: token.accent,
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: token.bar }}
                    aria-hidden="true"
                  />
                  {meta?.courseLabel ?? b.courseTag}
                </span>
              ) : null}
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={() => requestClose()}
              aria-label="Close schedule details"
              className="-mr-1.5 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-background hover:text-deep-navy"
            >
              <X size={18} strokeWidth={2.2} aria-hidden />
            </button>
          </div>

          {/* Full untruncated title */}
          <h2
            id="schedule-item-modal-title"
            className={cn(
              "mt-3 text-[19px] font-bold leading-snug tracking-tight text-deep-navy break-words",
              isDone && "line-through text-muted",
            )}
          >
            {b.title}
          </h2>

          {/* Full plan title subtitle for study sessions */}
          {isSessionLike && meta?.planTitle ? (
            <p className="mt-1 text-[13px] leading-snug text-muted">
              {meta.planTitle}
            </p>
          ) : null}

          {/* Time & schedule details block */}
          <div className="mt-4 flex flex-col gap-2 rounded-[16px] border-2 border-line bg-background p-3.5">
            <div className="flex items-center gap-2.5 text-[13px] text-deep-navy">
              <Clock3
                size={15}
                strokeWidth={2}
                className="shrink-0 text-primary"
                aria-hidden
              />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 font-mono text-[11.5px] font-semibold tabular sm:text-[12px]">
                <span className="whitespace-nowrap">{formatYMD(date)}</span>
                <span className="text-faint" aria-hidden="true">
                  ·
                </span>
                <span className="whitespace-nowrap">
                  {formatHhmm(b.start)} – {formatHhmm(b.end)}
                </span>
              </span>
              <span className="shrink-0 rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular text-muted">
                {formatGapMinutes(durationMin)}
              </span>
            </div>

            {isSessionLike && meta?.deliverableName ? (
              <div className="flex items-center gap-2.5 border-t border-grid pt-2 text-[12.5px] text-muted">
                <ListChecks
                  size={15}
                  strokeWidth={2}
                  className="shrink-0 text-muted"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate font-medium text-deep-navy">
                  {meta.deliverableName}
                  {meta.weightPercent !== null
                    ? ` · ${Math.round(meta.weightPercent)}%`
                    : ""}
                </span>
                {meta.dueDate ? (
                  <span className="shrink-0 font-mono text-[10.5px] tabular text-muted">
                    Due {formatYMD(meta.dueDate)}
                  </span>
                ) : null}
              </div>
            ) : null}

            {isClass ? (
              <p className="border-t border-grid pt-2 text-[12px] text-muted">
                Repeats every {dayName}. PlanDulu schedules study sessions
                around this slot automatically.
              </p>
            ) : null}

            {isBusy ? (
              <p className="border-t border-grid pt-2 text-[12px] text-muted">
                One-off busy time blocked out in your timetable.
              </p>
            ) : null}
          </div>

          {/* Subject color for fixed classes (applies to every class with
              the same name). 2.4: glides via .pd-collapse. */}
          {isClass && classCustomize ? (
            <div className="mt-4 rounded-[12px] border-2 border-line bg-background">
              <button
                type="button"
                onClick={() => setCustomizeOpen((v) => !v)}
                aria-expanded={customizeOpen}
                className="flex min-h-11 w-full items-center justify-between px-3.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-deep-navy"
              >
                Subject color
                <span
                  aria-hidden="true"
                  className={cn(
                    "text-faint transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    customizeOpen && "rotate-90",
                  )}
                >
                  ›
                </span>
              </button>
              <div className="pd-collapse" data-open={customizeOpen}>
                <div inert={!customizeOpen}>
                  <div className="flex flex-col gap-2.5 border-t border-grid px-3.5 py-3.5">
                    <div
                      className="flex flex-wrap items-center gap-2"
                      role="radiogroup"
                      aria-label="Subject color"
                    >
                      {COURSE_COLOR_KEYS.map((key) => {
                        const dot = COURSE_COLORS[key];
                        const selected = classCustomize.color === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={dot.label}
                            title={dot.label}
                            disabled={busy}
                            onClick={() => classCustomize.onSave(key)}
                            className={cn(
                              "flex h-8 w-8 items-center justify-center rounded-full transition-[transform,box-shadow] active:scale-95 disabled:opacity-50",
                              selected &&
                                "ring-2 ring-deep-navy ring-offset-2 ring-offset-background",
                            )}
                            style={{ backgroundColor: dot.bar }}
                          />
                        );
                      })}
                      <button
                        type="button"
                        aria-label="Auto color"
                        title="Auto color"
                        disabled={busy || classCustomize.color === undefined}
                        onClick={() => classCustomize.onSave(null)}
                        className={cn(
                          "flex h-8 min-w-8 items-center justify-center rounded-full border-2 border-dashed border-line px-1.5 font-mono text-[9px] font-bold text-muted transition-transform active:scale-95 disabled:opacity-40",
                        )}
                      >
                        Auto
                      </button>
                    </div>
                    <p className="text-[10.5px] leading-snug text-muted">
                      Applies to every &ldquo;{b.title}&rdquo; class in your
                      timetable.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* 2.2: per-course color + short nickname, saved to the owning
              plan. 2.4: glides open/shut via the .pd-collapse disclosure. */}
          {isSessionLike && courseCustomize ? (
            <div className="mt-4 rounded-[16px] border-2 border-line bg-background">
              <button
                type="button"
                onClick={() => setCustomizeOpen((v) => !v)}
                aria-expanded={customizeOpen}
                className="flex min-h-11 w-full items-center justify-between px-3.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-deep-navy"
              >
                Customize course
                <span
                  aria-hidden="true"
                  className={cn(
                    "text-faint transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    customizeOpen && "rotate-90",
                  )}
                >
                  ›
                </span>
              </button>
              <div className="pd-collapse" data-open={customizeOpen}>
                <div inert={!customizeOpen}>
                  <div className="flex flex-col gap-3.5 border-t border-grid px-3.5 py-3.5">
                    <div>
                      <p className="text-[11px] font-semibold text-foreground">
                        Calendar color
                      </p>
                      <div
                        className="mt-2 flex flex-wrap items-center gap-2"
                        role="radiogroup"
                        aria-label="Course calendar color"
                      >
                        {COURSE_COLOR_KEYS.map((key) => {
                          const dot = COURSE_COLORS[key];
                          const selected = courseCustomize.color === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              aria-label={dot.label}
                              title={dot.label}
                              disabled={busy}
                              onClick={() =>
                                courseCustomize.onSave({ color: key })
                              }
                              className={cn(
                                "flex h-8 w-8 items-center justify-center rounded-full transition-[transform,box-shadow] active:scale-95 disabled:opacity-50",
                                selected &&
                                  "ring-2 ring-deep-navy ring-offset-2 ring-offset-background",
                              )}
                              style={{ backgroundColor: dot.bar }}
                            />
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="course-short-label"
                        className="text-[11px] font-semibold text-foreground"
                      >
                        Short name
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="course-short-label"
                          type="text"
                          value={labelDraft ?? courseCustomize.shortLabel}
                          onChange={(e) => setLabelDraft(e.target.value)}
                          onBlur={commitLabel}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitLabel();
                            }
                          }}
                          placeholder="e.g. FYP, Stats"
                          maxLength={16}
                          disabled={busy}
                          className="h-11 min-w-0 flex-1 rounded-[8px] border border-line bg-surface px-3 text-[13px] leading-5 text-deep-navy disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={commitLabel}
                          disabled={busy || labelDraft === null}
                          className="h-11 shrink-0 btn-outline bg-surface px-4 text-[13px] text-foreground disabled:opacity-40"
                        >
                          Save
                        </button>
                      </div>
                      <p className="text-[10.5px] leading-snug text-muted">
                        Shown on calendar blocks and filter pills. Leave empty
                        to use the course code.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Actions */}
          {isSessionLike ? (
            <div className="mt-5 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onToggleDone(b);
                    requestClose();
                  }}
                  className={cn(
                    "flex h-11 flex-1 items-center justify-center gap-1.5 px-4 text-[13.5px]",
                    isDone ? "btn-outline" : "btn-pandan",
                  )}
                >
                  {isDone ? (
                    <>
                      <RotateCcw size={15} strokeWidth={2.2} aria-hidden />
                      Mark not done
                    </>
                  ) : (
                    <>
                      <Check size={16} strokeWidth={2.5} aria-hidden />
                      Mark done
                    </>
                  )}
                </button>

                {!isDone ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      requestClose(() => onStartFocus(b));
                    }}
                    aria-label="Start focus timer"
                    title="Start focus timer"
                    className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-secondary bg-primary-surface px-4 text-[13px] font-semibold text-primary-ink transition-colors hover:bg-secondary/40 active:scale-[0.98] disabled:opacity-50"
                  >
                    <Play size={14} fill="currentColor" aria-hidden />
                    Focus
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {!isDone ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onMove(b);
                      requestClose();
                    }}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 btn-outline bg-surface px-3 text-[13px] text-deep-navy disabled:opacity-50"
                  >
                    <CalendarClock size={15} strokeWidth={2} aria-hidden />
                    Move to next free slot
                  </button>
                ) : null}

                {onOpenSteps ? (
                  <button
                    type="button"
                    onClick={() => {
                      requestClose(() => onOpenSteps());
                    }}
                    className={cn(
                      "flex h-11 items-center justify-center gap-1 btn-outline bg-surface px-3.5 text-[13px] text-primary",
                      isDone && "flex-1",
                    )}
                  >
                    Steps
                    <ArrowRight size={14} strokeWidth={2.2} aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="mt-5 flex items-center gap-2">
              <Link
                href="/timetable"
                className="flex h-11 flex-1 items-center justify-center gap-1.5 btn-pandan px-4 text-[13.5px]"
              >
                Edit in timetable
                <ArrowRight size={15} strokeWidth={2.2} aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => requestClose()}
                className="h-11 btn-outline bg-surface px-4 text-[13.5px] text-deep-navy"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
