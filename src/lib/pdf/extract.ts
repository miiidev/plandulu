/**
 * Client-side PDF text extraction (phase 2 feature F4).
 *
 * HARD RULES (from AGENTS.md / HANDOVER-PHASE2.md section 6 F4):
 * - The PDF file NEVER reaches a server. Everything here runs in the
 *   browser: the file is read with FileReader-style APIs, text is extracted
 *   with pdfjs-dist, and the result goes into the brief textarea.
 * - No upload, no storage route, no logging of the extracted text.
 *
 * `pdfjs-dist` is dynamically imported so it is never in the initial page
 * bundle and never evaluated on the server. Its worker ships as the static
 * asset `public/pdf.worker.min.mjs` (kept in sync with the installed
 * pdfjs-dist version by `scripts/copy-pdf-worker.mjs` on npm install).
 */

import { itemsToText, looksScanned, SCANNED_THRESHOLD } from "./text";
import type { PDFDocumentProxy } from "pdfjs-dist";

/** Extracted text is capped at the brief's own maximum on the Start screen. */
export const MAX_BRIEF_CHARS = 12_000;

/** Refuse huge files early to protect phone memory. */
export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export type PdfExtractErrorKind = "too_large" | "invalid" | "scanned";

export class PdfExtractError extends Error {
  kind: PdfExtractErrorKind;

  constructor(kind: PdfExtractErrorKind, message: string) {
    super(message);
    this.name = "PdfExtractError";
    this.kind = kind;
  }
}

export interface PdfExtractResult {
  text: string;
  /** True when the extraction was cut at MAX_BRIEF_CHARS. */
  truncated: boolean;
}

/** Friendly message for each failure kind (English UI, no file details). */
export function pdfErrorMessage(kind: PdfExtractErrorKind): string {
  switch (kind) {
    case "too_large":
      return "That PDF is too large (the limit is 10 MB). Try splitting it or copying the text in manually.";
    case "invalid":
      return "That file could not be read as a PDF. Copy the text in manually instead.";
    case "scanned":
      return "This PDF looks scanned — copy the text in manually.";
  }
}

function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

/**
 * Extract text from a PDF File entirely in the browser.
 * Throws PdfExtractError with a user-facing message on any failure.
 */
export async function extractPdfText(
  file: File,
): Promise<PdfExtractResult> {
  if (file.size > MAX_PDF_BYTES) {
    throw new PdfExtractError("too_large", pdfErrorMessage("too_large"));
  }
  if (!isPdfFile(file)) {
    throw new PdfExtractError("invalid", pdfErrorMessage("invalid"));
  }

  // Dynamic import: pdfjs-dist never loads until a user actually picks a
  // file, and never loads on the server (SSR never runs this code path).
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  let doc: PDFDocumentProxy | null = null;
  try {
    try {
      doc = await loadingTask.promise;
    } catch {
      // Wrong format, corrupt file, password-protected, etc.
      throw new PdfExtractError("invalid", pdfErrorMessage("invalid"));
    }

    let text = "";
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      const runs: { str: string; hasEOL: boolean }[] = [];
      for (const item of content.items) {
        if ("str" in item) {
          runs.push({ str: item.str, hasEOL: item.hasEOL });
        }
      }
      const pageText = itemsToText(runs);
      if (pageNumber > 1 && text.length > 0 && pageText.length > 0) {
        text += "\n\n";
      }
      text += pageText;
    }

    if (looksScanned(text)) {
      throw new PdfExtractError("scanned", pdfErrorMessage("scanned"));
    }

    let truncated = false;
    if (text.length > MAX_BRIEF_CHARS) {
      text = text.slice(0, MAX_BRIEF_CHARS);
      truncated = true;
    }
    return { text, truncated };
  } finally {
    // Release the worker and parsed document even on error paths.
    await loadingTask.destroy().catch(() => undefined);
  }
}

export { SCANNED_THRESHOLD };
