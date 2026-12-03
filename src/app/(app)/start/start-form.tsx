"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { aiPlanToPlanData, planTitle, PENDING_PLAN_KEY, type PendingPlan } from "@/lib/ai/toPlanData";
import type { PlanFromAi } from "@/lib/ai/plan";
import { extractPdfText, PdfExtractError, MAX_BRIEF_CHARS } from "@/lib/pdf/extract";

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

  async function makePlan() {
    setError(null);
    if (brief.trim().length < MIN_BRIEF) {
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
      const body = (await response.json().catch(() => null)) as
        | { plan?: PlanFromAi; model?: string; error?: string; message?: string }
        | null;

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
        setError({ kind: "invalid", message: body.message ?? "The brief is not valid." });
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
        data: aiPlanToPlanData(body.plan, body.model ?? null),
      };
      sessionStorage.setItem(PENDING_PLAN_KEY, JSON.stringify(pending));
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
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Paste your assignment brief
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          The AI reads it and lists the deliverables, due dates, rubric and
          steps. The text is not stored anywhere.
        </p>
      </div>

      <label htmlFor="brief" className="text-xs font-semibold text-zinc-700">
        Assignment brief
      </label>
      <textarea
        id="brief"
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        rows={12}
        maxLength={MAX_BRIEF}
        placeholder="Paste the full brief here — tasks, due dates, marks, word counts, submission instructions…"
        className="w-full rounded-xl border border-zinc-300 p-3 text-sm"
      />
      <div className="flex justify-between text-xs">
        <span className={tooShort ? "text-amber-700" : "text-zinc-500"}>
          {tooShort ? `At least ${MIN_BRIEF - length} more characters needed.` : `${MIN_BRIEF}–${MAX_BRIEF} characters.`}
        </span>
        <span className="text-zinc-500">
          {length.toLocaleString()} / {MAX_BRIEF.toLocaleString()}
        </span>
      </div>

      {/* F4: upload a PDF — extracted in the browser only, never uploaded. */}
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor="pdf-upload"
          className={`inline-flex h-11 items-center rounded-xl border border-zinc-300 px-4 text-sm font-medium text-zinc-800 ${
            pdfBusy || submitting ? "opacity-50" : ""
          }`}
        >
          {pdfBusy ? "Extracting text…" : "or upload a PDF"}
        </label>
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
        <p className="text-xs text-zinc-500">
          The PDF is read on your phone — it is never uploaded.
        </p>
      </div>

      {pdfNote ? (
        <p className="text-xs text-amber-700">{pdfNote}</p>
      ) : null}
      {pdfError ? (
        <p role="alert" className="text-sm text-red-700">
          {pdfError}
        </p>
      ) : null}

      <div className="flex items-center gap-2">
        <label htmlFor="today" className="text-xs font-semibold text-zinc-700">
          Today&apos;s date
        </label>
        <input
          id="today"
          type="date"
          value={today}
          onChange={(e) => setToday(e.target.value)}
          className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
        />
      </div>

      <button
        type="button"
        onClick={makePlan}
        disabled={submitting}
        className="h-12 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-sm font-semibold text-white disabled:opacity-50"
      >
        {submitting ? "Reading the brief…" : "Make my plan"}
      </button>

      {submitting ? (
        <p className="text-sm text-zinc-600">This can take up to a minute.</p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className={`flex flex-col gap-2 rounded-xl p-3 text-sm ${
            error.kind === "limit"
              ? "bg-amber-50 text-amber-800"
              : error.kind === "invalid"
                ? "bg-red-50 text-red-700"
                : "bg-red-50 text-red-700"
          }`}
        >
          <p>{error.message}</p>
          {error.kind === "limit" || error.kind === "ai_failed" ? (
            <Link
              href="/review"
              className="font-medium underline"
            >
              Fill it in myself →
            </Link>
          ) : null}
        </div>
      ) : null}

      <Link href="/review" className="text-sm text-teal-700 underline">
        Fill it in myself
      </Link>
    </section>
  );
}
