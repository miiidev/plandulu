import { describe, expect, it } from "vitest";
import {
  itemsToText,
  looksScanned,
  visibleLength,
  type PdfTextItem,
} from "../src/lib/pdf/text";

function item(str: string, hasEOL = false): PdfTextItem {
  return { str, hasEOL };
}

describe("itemsToText", () => {
  it("returns empty text for no items", () => {
    expect(itemsToText([])).toBe("");
  });

  it("joins runs on one line and breaks at hasEOL", () => {
    const text = itemsToText([
      item("Assignment 1: "),
      item("Essay", true),
      item("Due Fri 18 Dec", false),
    ]);
    expect(text).toBe("Assignment 1: Essay\nDue Fri 18 Dec");
  });

  it("trims trailing spaces at line ends", () => {
    expect(itemsToText([item("Word   ", true), item("Next")])).toBe(
      "Word\nNext",
    );
  });

  it("keeps blank lines so the draft stays readable", () => {
    const text = itemsToText([item("Page one", true), item("", true), item("Page two")]);
    expect(text).toBe("Page one\n\nPage two");
  });

  it("emits a trailing final line without hasEOL", () => {
    expect(itemsToText([item("Last words")])).toBe("Last words");
  });

  it("emits no trailing newline when the last line is empty", () => {
    expect(itemsToText([item("Line", true), item("  ")])).toBe("Line\n");
  });

  it("concatenates multi-page extraction separated by the caller", () => {
    // extract.ts joins pages itself; this documents the per-page shape.
    const page = itemsToText([item("Intro", true), item("Body", true)]);
    expect(page).toBe("Intro\nBody\n");
  });
});

describe("visibleLength", () => {
  it("counts non-whitespace characters only", () => {
    expect(visibleLength("a b\tc\nd")).toBe(4);
    expect(visibleLength("")).toBe(0);
    expect(visibleLength(" \n\t ")).toBe(0);
  });
});

describe("looksScanned", () => {
  it("flags extraction below the scanned threshold", () => {
    expect(looksScanned("")).toBe(true);
    expect(looksScanned("a".repeat(39))).toBe(true);
  });

  it("accepts extraction at or above the threshold", () => {
    expect(looksScanned("a".repeat(40))).toBe(false);
    expect(looksScanned("A real assignment brief of considerable length.")).toBe(
      false,
    );
  });

  it("ignores whitespace when deciding", () => {
    expect(looksScanned("a\n".repeat(20))).toBe(true);
    expect(looksScanned("a\n".repeat(40))).toBe(false);
  });
});
