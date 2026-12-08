// receipts-cron: wakes the site every 15 minutes so Gmail sync + alerts run
// even when nobody has receipts open. Each call handles one user.
export default {
  async scheduled(event, env, ctx) {
    for (let i = 0; i < 30; i++) {
      const r = await fetch("https://receipts-28k.pages.dev/api/cron", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!d.user) break;
    }
  },
  async fetch() { return new Response("receipts cron is alive"); },
};
