/**
 * Static sitemap entries. scripts/check-inventory.test.mjs checks this list
 * against app page files. A new page.tsx must be added here or to SITEMAP_OMIT
 * with a reason.
 *
 * @typedef {"always"|"hourly"|"daily"|"weekly"|"monthly"|"yearly"|"never"} SitemapChangeFrequency
 * @typedef {{ path: string, changeFrequency: SitemapChangeFrequency, priority: number }} SitemapEntry
 * @typedef {{ path: string, source: string, because: string }} SitemapExtra
 */

/** @type {SitemapEntry[]} */
export const SITEMAP_PATHS = [
  { path: "", changeFrequency: "daily", priority: 1 },
  { path: "/dapps", changeFrequency: "daily", priority: 0.9 },
  { path: "/explore", changeFrequency: "daily", priority: 0.9 },
  { path: "/lookup", changeFrequency: "weekly", priority: 0.8 },
  { path: "/skr", changeFrequency: "daily", priority: 0.8 },
  { path: "/burn", changeFrequency: "daily", priority: 0.8 },
  { path: "/rks", changeFrequency: "daily", priority: 0.75 },
  { path: "/whales", changeFrequency: "daily", priority: 0.7 },
  { path: "/activations", changeFrequency: "weekly", priority: 0.7 },
  { path: "/winners", changeFrequency: "weekly", priority: 0.6 },
  { path: "/brand", changeFrequency: "monthly", priority: 0.5 },
  { path: "/whitepaper", changeFrequency: "monthly", priority: 0.6 },
  { path: "/seeker-fund", changeFrequency: "weekly", priority: 0.7 },
  { path: "/competitors", changeFrequency: "weekly", priority: 0.6 },
  { path: "/ledger", changeFrequency: "weekly", priority: 0.75 },
  { path: "/getdapp", changeFrequency: "weekly", priority: 0.7 },
  { path: "/das", changeFrequency: "weekly", priority: 0.6 },
  { path: "/sweep", changeFrequency: "weekly", priority: 0.6 },
  { path: "/snake", changeFrequency: "daily", priority: 0.85 },
  { path: "/developers", changeFrequency: "weekly", priority: 0.75 },
  { path: "/chat", changeFrequency: "weekly", priority: 0.7 },
  { path: "/llms.txt", changeFrequency: "weekly", priority: 0.7 },
  { path: "/llms-full.txt", changeFrequency: "weekly", priority: 0.65 },
  { path: "/solana.txt", changeFrequency: "monthly", priority: 0.6 },
  { path: "/openapi.json", changeFrequency: "weekly", priority: 0.7 },
  { path: "/api", changeFrequency: "weekly", priority: 0.7 },
  { path: "/export", changeFrequency: "weekly", priority: 0.5 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
  { path: "/license", changeFrequency: "yearly", priority: 0.3 },
  { path: "/copyright", changeFrequency: "yearly", priority: 0.3 },
];

/**
 * page.tsx routes that must not be copied into SITEMAP_PATHS.
 * The value is the reason an agent should leave the page unlisted.
 *
 * @type {Record<string, string>}
 */
export const SITEMAP_OMIT = {
  "/apps": "Public catalog URL is /dapps (rewrite). /dapps is already listed.",
  "/apps/manage": "Publisher editor, not a catalog landing page.",
  "/apps/[package]":
    "Package URLs are added from the live catalog in app/sitemap.ts.",
  "/id/[userDomain]": "Profiles are dynamic and are not enumerated.",
  "/pack": "Redirects to /.",
  "/usage": "Redirects to /das.",
  "/unsubscribe": "Transactional preference page, omitted on purpose.",
};

/**
 * Sitemap paths that are not a page.tsx file. `source` must exist.
 *
 * @type {SitemapExtra[]}
 */
export const SITEMAP_EXTRAS = [
  {
    path: "/dapps",
    source: "app/(pages)/apps/page.tsx",
    because: "next.config.ts rewrites /dapps to /apps.",
  },
  {
    path: "/llms.txt",
    source: "app/llms.txt/route.ts",
    because: "Agent discovery route.",
  },
  {
    path: "/llms-full.txt",
    source: "app/llms-full.txt/route.ts",
    because: "Long agent discovery route.",
  },
  {
    path: "/solana.txt",
    source: "app/solana.txt/route.ts",
    because: "Token registry text route.",
  },
  {
    path: "/openapi.json",
    source: "app/openapi.json/route.ts",
    because: "OpenAPI route.",
  },
  {
    path: "/api",
    source: "app/api/route.ts",
    because: "Public API index.",
  },
];
