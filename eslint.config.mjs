import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Cloudflare/OpenNext output:
    ".open-next/**",
    ".wrangler/**",
    "cloudflare-env.d.ts",
    // Minified pdfjs-dist worker copied by scripts/copy-pdf-worker.mjs (F4):
    "public/pdf.worker.min.mjs",
  ]),
]);

export default eslintConfig;
