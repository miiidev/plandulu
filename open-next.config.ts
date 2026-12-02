import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No R2 incremental cache: every page in this app is dynamic (auth-gated),
// so there is no ISR/SSG data to cache.
export default defineCloudflareConfig({});
