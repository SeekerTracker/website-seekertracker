import { CANONICAL_ORIGIN } from "../../app/(utils)/lib/site-origin.mjs";

/**
 * Cloudflare Cron Worker — calls seekertracker domain indexer.
 * Secret: CRON_SECRET (must match main app)
 */
const worker = {
  async scheduled(_event, env, _ctx) {
    const secret = env.CRON_SECRET;
    const url =
      env.INDEX_URL ||
      `${CANONICAL_ORIGIN}/api/cron/index-domains?limit=200&backfill=80`;
    const res = await fetch(url, {
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
    });
    const text = await res.text();
    console.log("index-domains", res.status, text.slice(0, 500));
    if (!res.ok) {
      throw new Error(`Indexer failed: ${res.status} ${text.slice(0, 200)}`);
    }
  },
};

export default worker;
