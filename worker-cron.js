// Cloudflare worker entry (phase 2, feature F9): wraps the OpenNext fetch
// handler and adds a `scheduled` handler so Cron Triggers can run the
// reminder sender. The scheduled event calls the /api/push/cron route
// through the SAME fetch handler — no network hop, no duplicated logic.
// CRON_SECRET is a server-side secret, read from the environment at runtime
// (never in the repo).

import opennext from "./.open-next/worker.js";

const handler = {
  async fetch(request, env, ctx) {
    return opennext.fetch(request, env, ctx);
  },

  async scheduled(_event, env, ctx) {
    const request = new Request("https://internal.invalid/api/push/cron", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.CRON_SECRET ?? ""}`,
      },
    });
    await opennext.fetch(request, env, ctx);
  },
};

export default handler;
