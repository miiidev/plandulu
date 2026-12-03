/**
 * Pure text assembly for client-side PDF extraction (phase 2 feature F4).
 *
 * The browser-only part of the extraction lives in `src/lib/pdf/extract.ts`
 * (it imports `pdfjs-dist`); everything testable lives here. The PDF text
 * never leaves the browser and is never logged or stored — it goes straight
 * into the brief textarea on the Start screen.
 */

/** One text run from pdf.js `getTextContent()`. */
export interface PdfTextItem {
  str: string;
  /** True when pdf.js says a line break follows this run. */
  hasEOL: boolean;
}

/**
 * A PDF whose extraction yields fewer than this many non-whitespace
 * characters is treated as scanned (images only) and refused.
 * Deliberately far below the brief's own 200-character minimum: a text PDF
 * with a short cover page still extracts normally.
 */
export const SCANNED_THRESHOLD = 40;

/**
 * Assemble pdf.js text runs into text. A run ends a line when `hasEOL` is
 * set; runs are otherwise concatenated directly (briefs written in Word /
 * Google Docs carry their spaces inside the runs). Trailing whitespace on
 * each line is trimmed; blank lines are kept so the user can read the draft
 * in the textarea.
 */
export function itemsToText(items: PdfTextItem[]): string {
  let out = "";
  let line = "";
  for (const item of items) {
    line += item.str;
    if (item.hasEOL) {
      out += `${line.trimEnd()}\n`;
      line = "";
    }
  }
  const last = line.trimEnd();
  if (last.length > 0) {
    out += last;
  }
  return out;
}

/** Number of characters excluding all whitespace. */
export function visibleLength(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/** True when a PDF extraction looks like a scanned/image-only document. */
export function looksScanned(text: string): boolean {
  return visibleLength(text) < SCANNED_THRESHOLD;
}
