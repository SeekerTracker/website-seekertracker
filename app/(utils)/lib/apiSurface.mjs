/**
 * Public and private HTTP surface.
 *
 * scripts/check-inventory.test.mjs compares this list to app/api route files.
 * A new route.ts must be added to PUBLIC_ENDPOINTS or PRIVATE_API_PREFIXES.
 * OpenAPI stubs for anything missing a handwritten schema come from fillOpenApiPaths.
 *
 * @typedef {"GET"|"POST"|"PATCH"|"PUT"|"DELETE"} HttpMethod
 * @typedef {{
 *   path: string,
 *   methods: HttpMethod[],
 *   auth: false,
 *   summary: string,
 *   example?: string,
 * }} PublicEndpoint
 */

/** @type {readonly string[]} */
export const PUBLIC_CORS_PREFIXES = [
  "/api",
  "/llms.txt",
  "/llms-full.txt",
  "/openapi.json",
  "/robots.txt",
  "/sitemap.xml",
  "/solana.txt",
];

/**
 * Exact paths that receive a short shared cache header in middleware.
 * @type {readonly string[]}
 */
export const DISCOVERY_EXACT_PATHS = [
  "/api",
  "/llms.txt",
  "/llms-full.txt",
  "/openapi.json",
  "/solana.txt",
];

/** Write / private routes that must not get open CORS. @type {readonly string[]} */
export const PRIVATE_API_PREFIXES = [
  "/api/cron",
  "/api/admin",
  "/api/dapps/claim",
  "/api/dapps/manage",
  "/api/export",
  "/api/unsubscribe",
  "/api/download",
];

/** @param {string} pathname */
export function isPublicCorsPath(pathname) {
  if (
    PRIVATE_API_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
    )
  ) {
    return false;
  }
  return PUBLIC_CORS_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
  );
}

/** @param {string} pathname */
export function isDiscoveryPath(pathname) {
  return DISCOVERY_EXACT_PATHS.includes(pathname);
}

/** @type {PublicEndpoint[]} */
export const PUBLIC_ENDPOINTS = [
  {
    path: "/api",
    methods: ["GET"],
    auth: false,
    summary:
      "API index: discovery links and public endpoint list (alias of /api/index)",
  },
  {
    path: "/api/index",
    methods: ["GET"],
    auth: false,
    summary: "API index: discovery links and public endpoint list",
  },
  {
    path: "/api/health",
    methods: ["GET"],
    auth: false,
    summary: "Liveness, domain count, catalog source (turso/snapshot)",
  },
  {
    path: "/api/price",
    methods: ["GET", "POST"],
    auth: false,
    summary: "SOL and SKR USD prices (Jupiter v3, DexScreener fallback)",
  },
  {
    path: "/api/domains",
    methods: ["GET", "POST"],
    auth: false,
    summary: "List/search .skr SeekerID domains",
    example: "?page=1&pageSize=50&sortBy=newest&query=meta",
  },
  {
    path: "/api/domain",
    methods: ["GET", "POST"],
    auth: false,
    summary: "Lookup one domain by name",
    example: '?domain=metasal.skr  or POST {"domain":"metasal.skr"}',
  },
  {
    path: "/api/lookup",
    methods: ["GET"],
    auth: false,
    summary: "Domains owned by a Solana wallet",
    example: "?wallet=<base58>",
  },
  {
    path: "/api/dappstore",
    methods: ["GET"],
    auth: false,
    summary: "Seeker dApp catalog (active/removed/all)",
    example: "?package=com.example.app | ?q=wallet | ?status=active",
  },
  {
    path: "/api/das",
    methods: ["GET"],
    auth: false,
    summary: "Daily / weekly / monthly active Seeker proxy",
  },
  {
    path: "/api/rks",
    methods: ["GET"],
    auth: false,
    summary: "Live $RKS holder-revenue stats",
  },
  {
    path: "/api/rks/holders",
    methods: ["GET"],
    auth: false,
    summary: "Top $RKS holders",
  },
  {
    path: "/api/skr/burns",
    methods: ["GET"],
    auth: false,
    summary: "Official SKR buy-and-burn totals from on-chain burns",
  },
  {
    path: "/api/skr/vault",
    methods: ["GET"],
    auth: false,
    summary: "SKR vault balances, price, supply, market cap",
  },
  {
    path: "/api/skr/summary",
    methods: ["GET"],
    auth: false,
    summary: "SKR ecosystem summary stats",
  },
  {
    path: "/api/skr/stakers",
    methods: ["GET"],
    auth: false,
    summary: "SKR staking participants",
  },
  {
    path: "/api/skr/report",
    methods: ["GET"],
    auth: false,
    summary: "SKR report payload",
  },
  {
    path: "/api/activations",
    methods: ["GET"],
    auth: false,
    summary: "SeekerID registration activity (day/week/month views)",
    example: "?view=day",
  },
  {
    path: "/api/competitors",
    methods: ["GET"],
    auth: false,
    summary: "Competitor / market comparison snapshot",
  },
  {
    path: "/api/seeker-fund",
    methods: ["GET"],
    auth: false,
    summary: "TRACKER fund fees + 24h volume (client shell stats)",
  },
  {
    path: "/api/tracker/holders",
    methods: ["GET"],
    auth: false,
    summary: "TRACKER holder leaderboard",
  },
  {
    path: "/api/allocation/{wallet}",
    methods: ["GET"],
    auth: false,
    summary: "Allocation data for a wallet",
  },
  {
    path: "/api/snake/config",
    methods: ["GET"],
    auth: false,
    summary: "Snake game config",
  },
  {
    path: "/api/snake/leaderboard",
    methods: ["GET"],
    auth: false,
    summary: "Snake leaderboard",
  },
  {
    path: "/api/snake/prize",
    methods: ["GET"],
    auth: false,
    summary: "Snake prize pool",
  },
  {
    path: "/api/sweep/contestants",
    methods: ["GET"],
    auth: false,
    summary: "Sweep contestants",
  },
  {
    path: "/api/sweep/winners",
    methods: ["GET"],
    auth: false,
    summary: "Recent sweep prize payouts",
  },
  {
    path: "/api/cherry/config",
    methods: ["GET"],
    auth: false,
    summary: "Seeker Tracker Chat embed status",
  },
  {
    path: "/api/cherry/messages",
    methods: ["GET", "POST"],
    auth: false,
    summary: "Seeker Tracker Chat room messages",
  },
  {
    path: "/openapi.json",
    methods: ["GET"],
    auth: false,
    summary: "OpenAPI 3.1 description of the public API",
  },
  {
    path: "/llms.txt",
    methods: ["GET"],
    auth: false,
    summary: "Agent discovery document (start here)",
  },
];

/**
 * Add a stub operation for every public /api method that has no handwritten schema.
 * Handwritten operations are left as they are.
 *
 * @param {Record<string, Record<string, unknown>>} paths
 * @returns {Record<string, Record<string, unknown>>}
 */
export function fillOpenApiPaths(paths) {
  const next = { ...paths };
  for (const endpoint of PUBLIC_ENDPOINTS) {
    if (!endpoint.path.startsWith("/api")) continue;
    const existing = { ...(next[endpoint.path] ?? {}) };
    for (const method of endpoint.methods) {
      const key = method.toLowerCase();
      if (existing[key]) continue;
      const slug = endpoint.path
        .replace(/[^a-zA-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      existing[key] = {
        operationId: `${key}_${slug}`,
        summary: endpoint.summary,
        responses: { "200": { description: endpoint.summary } },
      };
    }
    next[endpoint.path] = existing;
  }
  return next;
}
