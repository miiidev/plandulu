import type { NextConfig } from "next";

// Sensible security headers for a Next.js app on Vercel. (A strict CSP is
// intentionally NOT set: Next.js requires nonce/nonce-script plumbing that
// is easy to get wrong and break the app; revisit later if wanted.)
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=15552000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  /* config options here */
  // Every page in this app is behind cookie-based auth (dynamic rendering),
  // so Cache Components / prerendering are intentionally disabled.
  cacheComponents: false,
  partialPrefetching: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
