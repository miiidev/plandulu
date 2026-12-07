"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, FileUp } from "lucide-react";
import { toast } from "sonner";
import {
  aiPlanToPlanData,
  planTitle,
  PENDING_PLAN_KEY,
  type PendingPlan,
} from "@/lib/ai/toPlanData";
import type { PlanFromAi } from "@/lib/ai/plan";
import { loadUserPrefs } from "@/lib/userPrefs";
import { sampleBriefText } from "@/lib/sampleBrief";
import { PdfExtractError, MAX_BRIEF_CHARS } from "@/lib/pdf/extract";
import AiReadingCard from "../ai-reading-card";

/** Today's date (YYYY-MM-DD) in Malaysian time. */
export function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
}

const MIN_BRIEF = 200;
const MAX_BRIEF = 12_000;

interface ErrorState {
  kind: "invalid" | "limit" | "ai_failed" | "network";
  message: string;
}

export default function StartForm() {
  const router = useRouter();
  const [brief, setBrief] = useState("");
  const [today, setToday] = useState(todayInMalaysia());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ErrorState | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfNote, setPdfNote] = useState<string | null>(null);

  const length = brief.trim().length;
  const tooShort = length > 0 && length < MIN_BRIEF;

  // Feature F4: the PDF is read entirely in the browser (pdfjs-dist) and
  // the extracted text lands in the textarea for the user to check/fix.
  // The file and its text are never sent anywhere and never logged.
  async function handlePdf(file: File) {
    setPdfError(null);
    setPdfNote(null);
    setPdfBusy(true);
    try {
      // Lazy-load the PDF worker (Stage C): pdfjs is heavy and only
      // needed the moment a user picks a file, so initial route JS stays
      // minimal.
      const { extractPdfText } = await import("@/lib/pdf/extract");
      const { text, truncated } = await extractPdfText(file);
      setBrief(text);
      if (truncated) {
        setPdfNote(
          `The PDF had more than ${MAX_BRIEF_CHARS.toLocaleString()} characters — only the first ${MAX_BRIEF_CHARS.toLocaleString()} were kept. Check the text below.`,
        );
      }
    } catch (err) {
      setPdfError(
        err instanceof PdfExtractError
          ? err.message
          : "Could not read that PDF. Copy the text in manually instead.",
      );
    } finally {
      setPdfBusy(false);
    }
  }

  // 2.2: validation shake re-triggers on every failed attempt.
  const [shakeKey, setShakeKey] = useState(0);

  async function makePlan() {
    setError(null);
    if (brief.trim().length < MIN_BRIEF) {
      setShakeKey((k) => k + 1);
      setError({
        kind: "invalid",
        message: `The brief must be at least ${MIN_BRIEF} characters (currently ${brief.trim().length}).`,
      });
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief: brief.trim(), today }),
      });
      const body = (await response.json().catch(() => null)) as {
        plan?: PlanFromAi;
        model?: string;
        error?: string;
        message?: string;
      } | null;

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      if (body?.error === "limit") {
        setError({
          kind: "limit",
          message:
            "You've reached the daily limit of AI reads. You can still fill in your plan yourself.",
        });
        return;
      }

      if (body?.error === "invalid") {
        setError({
          kind: "invalid",
          message: body.message ?? "The brief is not valid.",
        });
        return;
      }

      if (body?.error === "ai_failed" || !body?.plan) {
        setError({
          kind: "ai_failed",
          message:
            "The AI couldn't read the brief just now — it can be slow or busy. Try again in a minute, or fill it in yourself.",
        });
        return;
      }

      // Success: convert on the client and hand over to Review.
      const pending: PendingPlan = {
        title: planTitle(body.plan),
        data: aiPlanToPlanData(body.plan, body.model ?? null, {
          // 2.3: the student's default finish-early buffer.
          defaultBufferDays: loadUserPrefs().defaultBufferDays,
        }),
      };
      sessionStorage.setItem(PENDING_PLAN_KEY, JSON.stringify(pending));
      toast.success("Brief read — check what we found");
      router.push("/review");
    } catch {
      setError({
        kind: "network",
        message:
          "Could not reach the server. Check your connection and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="flex flex-col">
      {/* R5: mobile/tablet flow header — hidden on desktop D2 (unified header owns it). */}
      <header className="border-b border-line bg-surface lg:hidden">
        <div className="mx-auto w-full max-w-md px-4 pb-4 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => router.back()}
                aria-label="Back"
                className="-ml-2 flex h-11 w-11 items-center justify-center rounded-[8px] text-deep-navy hover:bg-background"
              >
                <ChevronLeft size={20} strokeWidth={2} aria-hidden />
              </button>
              <h1 className="text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
                New brief
              </h1>
            </div>
            <span className="rounded-full bg-primary-surface px-2.5 py-1 font-mono text-[11px] font-medium tabular text-primary-ink">
              1 of 2
            </span>
          </div>
          <p className="mt-1 text-[13px] text-muted">
            Paste the brief your lecturer gave you. The text is not stored
            anywhere.
          </p>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-8 pt-4 md:max-w-2xl lg:max-w-none lg:px-0 lg:pb-0 lg:pt-0">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="brief"
            className="text-xs font-semibold text-deep-navy"
          >
            Assignment brief
          </label>
          <span className="font-mono text-[11px] tabular text-muted">
            {length.toLocaleString()} / {MAX_BRIEF.toLocaleString()}
          </span>
        </div>
        <textarea
          id="brief"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={11}
          maxLength={MAX_BRIEF}
          disabled={submitting}
          placeholder="Paste the full brief here — tasks, due dates, marks, word counts, submission instructions…"
          className="w-full rounded-[16px] border-2 border-line bg-surface p-3.5 text-[13px] leading-5 leading-relaxed text-deep-navy placeholder:text-faint disabled:opacity-60"
        />
        <p
          className={`text-xs ${tooShort ? "font-medium text-urgent" : "text-muted"}`}
        >
          {tooShort
            ? `At least ${MIN_BRIEF - length} more characters needed.`
            : `We only extract structure — we never write your assignment (${MIN_BRIEF}–${MAX_BRIEF} chars).`}
        </p>

        {/* F4 + 3.1: upload a PDF (read locally in the browser, never
          uploaded) — or fill the textarea with a try-it sample brief. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
          <label
            htmlFor="pdf-upload"
            className={`flex flex-1 cursor-pointer items-center gap-3 rounded-[12px] border border-dashed border-secondary bg-background p-3.5 transition-colors hover:bg-primary-surface/40 ${
              pdfBusy || submitting ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-surface text-primary-ink">
              <FileUp size={18} strokeWidth={1.75} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold text-deep-navy">
                {pdfBusy ? "Extracting text…" : "Upload PDF brief instead"}
              </span>
              <span className="block text-[11.5px] text-muted">
                PDF up to 10 MB · read locally in your browser
              </span>
            </span>
            <input
              id="pdf-upload"
              type="file"
              accept="application/pdf,.pdf"
              disabled={pdfBusy || submitting}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handlePdf(file);
              }}
              className="sr-only"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setBrief(sampleBriefText(today));
              setPdfError(null);
              setPdfNote(
                "Sample brief loaded — it's marked as a sample and safe to try.",
              );
            }}
            disabled={submitting || pdfBusy}
            className="h-11 shrink-0 btn-outline bg-surface px-4 text-[13px] text-primary disabled:opacity-50 sm:self-center"
          >
            Try a sample brief
          </button>
        </div>

        {pdfNote ? (
          <p className="text-xs font-medium text-primary-ink">{pdfNote}</p>
        ) : null}
        {pdfError ? (
          <p role="alert" className="text-[13px] leading-5 text-danger">
            {pdfError}
          </p>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="today"
            className="text-xs font-semibold text-deep-navy"
          >
            Today&apos;s date
          </label>
          <input
            id="today"
            type="date"
            value={today}
            onChange={(e) => setToday(e.target.value)}
            disabled={submitting}
            className="h-11 rounded-[8px] border border-line bg-surface px-3 font-mono text-[13px] leading-5 tabular text-deep-navy disabled:opacity-60"
          />
        </div>

        <button
          type="button"
          onClick={makePlan}
          disabled={submitting}
          aria-busy={submitting}
          className="h-11 btn-pandan text-[13px] leading-5 disabled:opacity-50"
        >
          {submitting ? "Reading your brief…" : "Read my brief"}
        </button>

        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>Your brief text is never stored or logged.</span>
          <Link
            href="/review"
            className={`shrink-0 font-semibold text-primary hover:text-deep-navy ${
              submitting ? "pointer-events-none opacity-50" : ""
            }`}
          >
            Or enter manually ›
          </Link>
        </div>

        {submitting ? <AiReadingCard /> : null}

        {error ? (
          <div
            key={`error-shake-${shakeKey}`}
            role="alert"
            className={`pd-shake flex flex-col gap-2 rounded-[12px] border-2 p-3 text-[13px] leading-5 font-medium ${
              error.kind === "limit"
                ? "border-urgent-border bg-urgent-bg text-urgent-text"
                : "border-danger-border bg-danger-bg text-danger-text"
            }`}
          >
            <p>{error.message}</p>
            {error.kind === "limit" || error.kind === "ai_failed" ? (
              <Link href="/review" className="font-medium underline">
                Fill it in myself →
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
