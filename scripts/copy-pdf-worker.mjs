// Copies pdfjs-dist's browser worker into public/ as a static asset so it
// is served same-origin (no bundler-specific worker config needed on
// Turbopack/webpack/Cloudflare). Runs on npm install (postinstall) so the
// committed copy can never drift from the installed pdfjs-dist version.
// If the file is already identical, nothing is written.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(
  root,
  "node_modules",
  "pdfjs-dist",
  "build",
  "pdf.worker.min.mjs",
);
const target = join(root, "public", "pdf.worker.min.mjs");

try {
  if (readFileSync(target).equals(readFileSync(source))) {
    console.log("pdf.worker.min.mjs already up to date");
    process.exit(0);
  }
} catch {
  // Target missing — fall through to the copy.
}

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
console.log("Copied pdf.worker.min.mjs into public/ (matches installed pdfjs-dist)");
