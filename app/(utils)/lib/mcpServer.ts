/**
 * Seeker Tracker MCP server (stateless, read-only).
 *
 * Minimal spec-compliant Streamable HTTP handler (JSON-RPC 2.0 over POST).
 * Tools wrap the site's existing public API route handlers in-process, so no
 * self-fetch loop on Cloudflare Workers and no extra upstream load.
 */
import { NextRequest } from "next/server";
import { type McpToolName, MCP_TOOL_NAMES } from "app/(utils)/lib/mcpDiscovery";
import { SITE_ORIGIN } from "app/(utils)/lib/publicApi";
import { GET as dappstoreGET } from "app/api/dappstore/route";
import { GET as domainsGET } from "app/api/domains/route";
import { GET as domainGET } from "app/api/domain/route";
import { GET as lookupGET } from "app/api/lookup/route";
import { GET as dasGET } from "app/api/das/route";
import { GET as priceGET } from "app/api/price/route";
import { GET as burnsGET } from "app/api/skr/burns/route";
import { GET as vaultGET } from "app/api/skr/vault/route";
import { GET as stakersGET } from "app/api/skr/stakers/route";
import { GET as activationsGET } from "app/api/activations/route";
import { GET as winnersGET } from "app/api/sweep/winners/route";
import { GET as snakeGET } from "app/api/snake/leaderboard/route";
import { GET as fundGET } from "app/api/seeker-fund/route";
import { GET as healthGET } from "app/api/health/route";

export const MCP_SERVER_INFO = {
  name: "seekertracker",
  title: "Seeker Tracker",
  version: "1.0.0",
};

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

export const MCP_INSTRUCTIONS =
  "Read-only data from seekertracker.com: Solana Seeker dApp Store catalog, .skr SeekerID domains, daily active users, SKR token stats, SOL/SKR prices, sweep winners and the snake leaderboard. No auth. All tools are read-only.";

// ─── JSON-RPC types ───

type JsonRpcId = string | number | null;
type JsonRpcRequest = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
};

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

type Args = Record<string, unknown>;

type Tool = {
  name: McpToolName;
  title: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
  };
  annotations: {
    readOnlyHint: true;
    destructiveHint: false;
    idempotentHint: true;
    openWorldHint: boolean;
  };
  run: (args: Args) => Promise<unknown>;
};

class ToolInputError extends Error {}

class RouteCallError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "RouteCallError";
    this.status = status;
  }
}

function routeStatus(error: unknown): number | undefined {
  return error instanceof RouteCallError ? error.status : undefined;
}

// ─── arg helpers ───

function str(a: Args, key: string, opts?: { required?: boolean; max?: number }): string {
  const v = a[key];
  if (v == null || v === "") {
    if (opts?.required) throw new ToolInputError(`Missing required argument "${key}"`);
    return "";
  }
  if (typeof v !== "string") throw new ToolInputError(`Argument "${key}" must be a string`);
  const s = v.trim();
  if (s.length > (opts?.max ?? 200)) throw new ToolInputError(`Argument "${key}" is too long`);
  if (opts?.required && !s) throw new ToolInputError(`Missing required argument "${key}"`);
  return s;
}

function int(a: Args, key: string, def: number, min: number, max: number): number {
  const v = a[key];
  if (v == null || v === "") return def;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) throw new ToolInputError(`Argument "${key}" must be a number`);
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function oneOf<const T extends readonly string[]>(
  a: Args,
  key: string,
  allowed: T,
  def: T[number],
): T[number] {
  const v = a[key];
  if (v == null || v === "") return def;
  if (typeof v !== "string" || !allowed.some((item) => item === v)) {
    throw new ToolInputError(`Argument "${key}" must be one of: ${allowed.join(", ")}`);
  }
  return v as T[number];
}

/** Schema enum and the runtime check share one array, so they cannot drift. */
function enumParam<const T extends readonly [string, ...string[]]>(values: T, description?: string) {
  return {
    schema(def: T[number]) {
      return {
        type: "string" as const,
        enum: [...values],
        default: def,
        ...(description ? { description } : {}),
      };
    },
    read(a: Args, key: string, def: T[number]) {
      return oneOf(a, key, values, def);
    },
  };
}

// ─── in-process route calls ───

async function callRoute(
  handler: (req: NextRequest) => Promise<Response> | Response,
  path: string,
  params: Record<string, string | number | undefined> = {}
): Promise<unknown> {
  const url = new URL(path, SITE_ORIGIN);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  const res = await handler(new NextRequest(url));
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const msg =
      (body as { error?: string; message?: string } | null)?.error ||
      (body as { message?: string } | null)?.message ||
      `HTTP ${res.status}`;
    throw new RouteCallError(`${msg} (upstream status ${res.status})`, res.status);
  }
  return body;
}

// ─── dApp catalog ───

type DappSummary = {
  package: string;
  name: string | null;
  subtitle: string | null;
  description: string | null;
  icon: string | null;
  developer: string | null;
  website: string | null;
  twitter: string | null;
  categories: string[];
  rating: number | null;
  ratingCount: number;
  status: string;
  firstSeenAt: string | null;
  updatedOn: string | null;
  version: string | null;
  url: string;
};

type RawDapp = {
  androidPackage?: string;
  status?: string;
  firstSeenAt?: string | null;
  removedAt?: string | null;
  rating?: { rating?: number; reviewsByRating?: number[] } | null;
  lastRelease?: {
    displayName?: string;
    subtitle?: string;
    description?: string;
    updatedOn?: string;
    newInVersion?: string | null;
    privacyPolicyUrl?: string | null;
    blurb?: string | null;
    claimed?: boolean | null;
    icon?: { uri?: string } | null;
    publisherDetails?: {
      name?: string;
      website?: string;
      twitter?: string;
      websiteOverride?: string;
    } | null;
    androidDetails?: { version?: string } | null;
  } | null;
};

function summarize(node: RawDapp, categories: string[]): DappSummary {
  const rel = node.lastRelease ?? {};
  const pub = rel.publisherDetails ?? {};
  const pkg = node.androidPackage ?? "";
  const reviews = node.rating?.reviewsByRating ?? [];
  return {
    package: pkg,
    name: rel.displayName ?? null,
    subtitle: rel.subtitle ?? null,
    description: rel.description ?? null,
    icon: rel.icon?.uri ?? null,
    developer: pub.name ?? null,
    website: pub.websiteOverride || pub.website || null,
    twitter: pub.twitter || null,
    categories,
    rating: node.rating?.rating ?? null,
    ratingCount: reviews.reduce((s, n) => s + (Number(n) || 0), 0),
    status: node.status ?? "active",
    firstSeenAt: node.firstSeenAt ?? null,
    updatedOn: rel.updatedOn ?? null,
    version: rel.androidDetails?.version ?? null,
    url: `${SITE_ORIGIN}/dapps/${pkg}`,
  };
}

const catalogCache = new Map<string, { at: number; apps: DappSummary[] }>();
const CATALOG_TTL_MS = 60_000;

async function loadCatalog(status: "active" | "removed" | "all"): Promise<DappSummary[]> {
  const hit = catalogCache.get(status);
  if (hit && Date.now() - hit.at < CATALOG_TTL_MS) return hit.apps;

  const body = (await callRoute(dappstoreGET, "/api/dappstore", { status })) as {
    data?: {
      explore?: {
        units?: {
          edges?: {
            node?: {
              category?: { name?: string };
              dApps?: { edges?: { node?: RawDapp }[] };
            };
          }[];
        };
      };
    };
  };

  const byPkg = new Map<string, { node: RawDapp; cats: Set<string> }>();
  for (const unit of body.data?.explore?.units?.edges ?? []) {
    const cat = unit.node?.category?.name ?? "Uncategorised";
    for (const e of unit.node?.dApps?.edges ?? []) {
      const n = e.node;
      if (!n?.androidPackage) continue;
      const entry = byPkg.get(n.androidPackage) ?? { node: n, cats: new Set<string>() };
      entry.cats.add(cat);
      byPkg.set(n.androidPackage, entry);
    }
  }
  const apps = [...byPkg.values()].map((v) => summarize(v.node, [...v.cats]));
  catalogCache.set(status, { at: Date.now(), apps });
  return apps;
}

function clip(s: string | null, n: number): string | null {
  if (!s) return s;
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
}

function listView(a: DappSummary) {
  return { ...a, description: clip(a.description, 240) };
}

function norm(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().trim();
}

function pageOf<T>(items: T[], offset: number, limit: number) {
  return {
    total: items.length,
    offset,
    limit,
    returned: Math.max(0, Math.min(limit, items.length - offset)),
    hasMore: offset + limit < items.length,
    nextOffset: offset + limit < items.length ? offset + limit : null,
    items: items.slice(offset, offset + limit),
  };
}

const STATUS = ["active", "removed", "all"] as const;
const DAPP_SORTS = ["newest", "oldest", "name", "rating", "reviews", "updated"] as const;
const DOMAIN_SORTS = ["newest", "oldest", "name", "name-reverse", "length"] as const;
const ACTIVATION_VIEWS = ["day", "week", "month"] as const;
const SNAKE_PERIODS = ["all", "weekly", "daily"] as const;

const dappStatus = enumParam(STATUS, "active (listed now), removed (delisted) or all.");
const dappSort = enumParam(DAPP_SORTS, "Sort order.");
const domainSort = enumParam(DOMAIN_SORTS);
const activationView = enumParam(ACTIVATION_VIEWS);
const snakePeriod = enumParam(SNAKE_PERIODS);

function sortApps(apps: DappSummary[], sort: (typeof DAPP_SORTS)[number]) {
  const cmpStr = (x: string | null, y: string | null) => (y ?? "").localeCompare(x ?? "");
  const out = [...apps];
  switch (sort) {
    case "newest":
      return out.sort((x, y) => cmpStr(x.firstSeenAt, y.firstSeenAt));
    case "oldest":
      return out.sort((x, y) => -cmpStr(x.firstSeenAt, y.firstSeenAt));
    case "updated":
      return out.sort((x, y) => cmpStr(x.updatedOn, y.updatedOn));
    case "rating":
      return out.sort((x, y) => (y.rating ?? 0) - (x.rating ?? 0) || y.ratingCount - x.ratingCount);
    case "reviews":
      return out.sort((x, y) => y.ratingCount - x.ratingCount);
    case "name":
      return out.sort((x, y) => norm(x.name).localeCompare(norm(y.name)));
  }
}

async function searchDapps(a: Args, defaultSort: (typeof DAPP_SORTS)[number]) {
  const q = norm(str(a, "query"));
  const category = norm(str(a, "category"));
  const developer = norm(str(a, "developer"));
  const status = dappStatus.read(a, "status", "active");
  const sort = dappSort.read(a, "sort", defaultSort);
  const limit = int(a, "limit", 20, 1, 50);
  const offset = int(a, "offset", 0, 0, 100_000);
  const sinceDays = a.sinceDays == null ? 0 : int(a, "sinceDays", 0, 0, 3650);

  let apps = await loadCatalog(status);
  if (q) {
    apps = apps.filter((x) =>
      [x.name, x.subtitle, x.package, x.developer, x.description].some((f) => norm(f).includes(q))
    );
  }
  if (category) apps = apps.filter((x) => x.categories.some((c) => norm(c) === category || norm(c).includes(category)));
  if (developer) {
    apps = apps.filter(
      (x) => norm(x.developer).includes(developer) || norm(x.twitter).replace(/^@/, "") === developer.replace(/^@/, "")
    );
  }
  if (sinceDays) {
    const cutoff = Date.now() - sinceDays * 86_400_000;
    apps = apps.filter((x) => x.firstSeenAt && Date.parse(x.firstSeenAt) >= cutoff);
  }
  const sorted = sortApps(apps, sort);
  const page = pageOf(sorted, offset, limit);
  return { ...page, items: page.items.map(listView) };
}

// ─── Tools ───

const lim = (def: number, max: number, what = "results") => ({
  type: "integer",
  minimum: 1,
  maximum: max,
  default: def,
  description: `Max ${what} to return (1-${max}).`,
});

const DAPP_FILTER_PROPS = {
  query: { type: "string", description: "Free text matched against app name, subtitle, description, package and developer." },
  category: { type: "string", description: 'Category name, e.g. "DeFi", "Games". Use list_dapp_categories for valid names.' },
  developer: { type: "string", description: "Developer/publisher name (substring) or X handle." },
  status: dappStatus.schema("active"),
  limit: lim(20, 50, "apps"),
  offset: { type: "integer", minimum: 0, default: 0, description: "Pagination offset." },
};

const ro = (openWorld = false) =>
  ({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: openWorld }) as const;

type MissingMcpHandler<T extends readonly { name: string }[]> = Exclude<McpToolName, T[number]["name"]>;

function defineTools<const T extends readonly Tool[]>(
  tools: [MissingMcpHandler<T>] extends [never]
    ? T
    : [
        "Add a TOOLS handler for every name in MCP_TOOL_NAMES (app/(utils)/lib/mcpDiscovery.ts), or remove the name there.",
        MissingMcpHandler<T>,
      ],
): T {
  const list = tools as readonly Tool[];
  const seen = new Set<string>(list.map((tool) => tool.name));
  for (const name of MCP_TOOL_NAMES) {
    if (!seen.has(name)) {
      throw new Error(
        `MCP tool "${name}" is listed in MCP_TOOL_NAMES (app/(utils)/lib/mcpDiscovery.ts) but TOOLS has no handler. Add the handler or delete the name.`,
      );
    }
  }
  return list as T;
}

const TOOLS = defineTools([
  {
    name: "search_dapps",
    title: "Search Seeker dApps",
    description:
      "Search and filter the Solana Seeker dApp Store catalog by text, category and developer. Returns paginated app summaries (package, name, developer, categories, rating, first seen date, link).",
    inputSchema: {
      type: "object",
      properties: {
        ...DAPP_FILTER_PROPS,
        sort: dappSort.schema("name"),
      },
      additionalProperties: false,
    },
    annotations: ro(),
    run: (a) => searchDapps(a, "name"),
  },
  {
    name: "list_new_dapps",
    title: "List newly listed Seeker dApps",
    description:
      "Most recently first-seen Seeker dApps (newest first). Optionally restrict to the last N days.",
    inputSchema: {
      type: "object",
      properties: {
        sinceDays: { type: "integer", minimum: 1, maximum: 3650, description: "Only apps first seen in the last N days." },
        category: DAPP_FILTER_PROPS.category,
        developer: DAPP_FILTER_PROPS.developer,
        limit: lim(20, 50, "apps"),
        offset: DAPP_FILTER_PROPS.offset,
      },
      additionalProperties: false,
    },
    annotations: ro(),
    run: (a) => searchDapps({ ...a, sort: "newest" }, "newest"),
  },
  {
    name: "get_dapp",
    title: "Get Seeker dApp details",
    description: "Full details for one Seeker dApp by Android package name, e.g. com.seekertracker.",
    inputSchema: {
      type: "object",
      properties: { package: { type: "string", description: "Android package name, e.g. com.seekertracker" } },
      required: ["package"],
      additionalProperties: false,
    },
    annotations: ro(true),
    run: async (a) => {
      const pkg = str(a, "package", { required: true, max: 200 });
      try {
        const body = (await callRoute(dappstoreGET, "/api/dappstore", { package: pkg })) as {
          app?: RawDapp;
          source?: string;
        };
        const app = body.app;
        if (!app) throw new ToolInputError(`App not found: ${pkg}`);
        const base = summarize(app, []);
        const rel = app.lastRelease ?? {};
        return {
          ...base,
          categories: undefined,
          rating: app.rating ?? null,
          release: {
            newInVersion: rel.newInVersion ?? null,
            privacyPolicyUrl: rel.privacyPolicyUrl ?? null,
            blurb: rel.blurb ?? null,
            claimed: rel.claimed ?? null,
            androidDetails: rel.androidDetails ?? null,
          },
          publisher: rel.publisherDetails ?? null,
          removedAt: app.removedAt ?? null,
        };
      } catch (e) {
        if (routeStatus(e) === 404) throw new ToolInputError(`App not found: ${pkg}`);
        throw e;
      }
    },
  },
  {
    name: "list_dapp_categories",
    title: "List Seeker dApp categories",
    description: "All dApp Store categories with the number of active apps in each.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: ro(),
    run: async () => {
      const apps = await loadCatalog("active");
      const counts = new Map<string, number>();
      for (const x of apps) for (const c of x.categories) counts.set(c, (counts.get(c) ?? 0) + 1);
      return {
        totalActiveApps: apps.length,
        categories: [...counts.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name)),
      };
    },
  },
  {
    name: "list_dapp_developers",
    title: "List Seeker dApp developers",
    description: "Developers/publishers in the dApp Store with app counts, optionally filtered by name. Use the name with search_dapps developer filter.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Developer name substring." },
        limit: lim(25, 100, "developers"),
        offset: DAPP_FILTER_PROPS.offset,
      },
      additionalProperties: false,
    },
    annotations: ro(),
    run: async (a) => {
      const q = norm(str(a, "query"));
      const limit = int(a, "limit", 25, 1, 100);
      const offset = int(a, "offset", 0, 0, 100_000);
      const apps = await loadCatalog("active");
      const devs = new Map<string, { name: string; twitter: string | null; apps: number }>();
      for (const x of apps) {
        const name = (x.developer ?? "").trim();
        if (!name) continue;
        const k = norm(name);
        const d = devs.get(k) ?? { name, twitter: x.twitter, apps: 0 };
        d.apps += 1;
        d.twitter = d.twitter || x.twitter;
        devs.set(k, d);
      }
      let list = [...devs.values()];
      if (q) list = list.filter((d) => norm(d.name).includes(q));
      list.sort((x, y) => y.apps - x.apps || x.name.localeCompare(y.name));
      return pageOf(list, offset, limit);
    },
  },
  {
    name: "lookup_seekerid",
    title: "Look up a .skr SeekerID",
    description: "Look up a .skr SeekerID domain (e.g. metasal or metasal.skr): owner wallet, registration time and global rank.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "SeekerID name, with or without .skr" } },
      required: ["name"],
      additionalProperties: false,
    },
    annotations: ro(),
    run: async (a) => {
      const name = str(a, "name", { required: true, max: 100 });
      try {
        const r = (await callRoute(domainGET, "/api/domain", { domain: name })) as Record<string, unknown>;
        return {
          name: `${r.subdomain}${r.domain}`,
          owner: r.owner,
          createdAt: r.createdAt,
          rank: r.rank,
          url: `${SITE_ORIGIN}/id/${r.subdomain}${r.domain}`,
        };
      } catch (e) {
        if (routeStatus(e) === 404) throw new ToolInputError(`SeekerID not found: ${name}`);
        throw e;
      }
    },
  },
  {
    name: "lookup_wallet_seekerids",
    title: "SeekerIDs owned by a wallet",
    description: "List the .skr SeekerIDs owned by a Solana wallet address.",
    inputSchema: {
      type: "object",
      properties: { wallet: { type: "string", description: "Solana wallet address (base58)." } },
      required: ["wallet"],
      additionalProperties: false,
    },
    annotations: ro(),
    run: async (a) => {
      const wallet = str(a, "wallet", { required: true, max: 64 });
      try {
        return await callRoute(lookupGET, "/api/lookup", { wallet });
      } catch (e) {
        if (routeStatus(e) === 400) throw new ToolInputError(e instanceof Error ? e.message : "Bad request");
        throw e;
      }
    },
  },
  {
    name: "search_seekerids",
    title: "Search or list recent SeekerIDs",
    description:
      "Search/list .skr SeekerIDs. With no query and sortBy=newest this returns the most recent registrations. Paginated.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Substring of the name to match." },
        sortBy: domainSort.schema("newest"),
        page: { type: "integer", minimum: 1, default: 1 },
        pageSize: lim(20, 100, "domains per page"),
      },
      additionalProperties: false,
    },
    annotations: ro(),
    run: async (a) => {
      const sortBy = domainSort.read(a, "sortBy", "newest");
      const body = (await callRoute(domainsGET, "/api/domains", {
        query: str(a, "query", { max: 100 }),
        sortBy,
        page: int(a, "page", 1, 1, 1_000_000),
        pageSize: int(a, "pageSize", 20, 1, 100),
      })) as {
        pagination?: unknown;
        totalDomains?: number;
        data?: { subdomain: string; domain: string; created_at: string; owner: string; rank: number }[];
      };
      return {
        totalDomains: body.totalDomains,
        pagination: body.pagination,
        domains: (body.data ?? []).map((d) => ({
          name: `${d.subdomain}${d.domain}`,
          owner: d.owner,
          createdAt: d.created_at,
          rank: d.rank,
        })),
      };
    },
  },
  {
    name: "get_seekerid_activations",
    title: "SeekerID registration activity",
    description: "SeekerID registrations over time (daily, weekly or monthly buckets) plus today/week/month counts.",
    inputSchema: {
      type: "object",
      properties: { view: activationView.schema("day") },
      additionalProperties: false,
    },
    annotations: ro(),
    run: (a) =>
      callRoute(activationsGET, "/api/activations", { view: activationView.read(a, "view", "day") }),
  },
  {
    name: "get_daily_active_users",
    title: "Seeker daily/weekly/monthly active users",
    description:
      "Seeker network usage: daily (DAU), weekly (WAU) and monthly (MAU) active Seeker devices, indexed device count and recent history.",
    inputSchema: {
      type: "object",
      properties: { historyDays: { type: "integer", minimum: 0, maximum: 365, default: 14, description: "Days of history to include (0 for none)." } },
      additionalProperties: false,
    },
    annotations: ro(true),
    run: async (a) => {
      const days = int(a, "historyDays", 14, 0, 365);
      const d = (await callRoute(dasGET, "/api/das")) as { history?: unknown[] } & Record<string, unknown>;
      const history = Array.isArray(d.history) ? d.history : [];
      return { ...d, history: days ? history.slice(-days) : [] };
    },
  },
  {
    name: "get_prices",
    title: "SOL and SKR prices",
    description: "Current SOL and SKR prices in USD.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: ro(true),
    run: () => callRoute(priceGET, "/api/price"),
  },
  {
    name: "get_skr_stats",
    title: "SKR token stats",
    description: "SKR token stats: price, staked vault balance, holders and number of stakers.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: ro(true),
    run: async () => {
      const [vault, stakers] = await Promise.allSettled([
        callRoute(vaultGET, "/api/skr/vault"),
        callRoute(stakersGET, "/api/skr/stakers"),
      ]);
      if (vault.status === "rejected" && stakers.status === "rejected") throw vault.reason;
      return {
        vault: vault.status === "fulfilled" ? vault.value : { error: String(vault.reason?.message ?? vault.reason) },
        stakers: stakers.status === "fulfilled" ? stakers.value : { error: String(stakers.reason?.message ?? stakers.reason) },
      };
    },
  },
  {
    name: "get_skr_burns",
    title: "SKR buy-and-burn totals",
    description: "Official SKR buy-and-burn totals (total burned, last 30 days, burn count) and the most recent burns.",
    inputSchema: {
      type: "object",
      properties: { recent: { type: "integer", minimum: 0, maximum: 50, default: 5, description: "How many recent burns to include." } },
      additionalProperties: false,
    },
    annotations: ro(true),
    run: async (a) => {
      const n = int(a, "recent", 5, 0, 50);
      const d = (await callRoute(burnsGET, "/api/skr/burns")) as { recent?: unknown[] } & Record<string, unknown>;
      return { ...d, recent: (d.recent ?? []).slice(0, n) };
    },
  },
  {
    name: "get_sweep_winners",
    title: "Sweep reward winners",
    description: "Recent winners of the Seeker Tracker sweep drip rewards.",
    inputSchema: {
      type: "object",
      properties: { limit: lim(10, 50, "winners") },
      additionalProperties: false,
    },
    annotations: ro(true),
    run: async (a) => {
      const n = int(a, "limit", 10, 1, 50);
      const d = (await callRoute(winnersGET, "/api/sweep/winners")) as { winners?: unknown[] } & Record<string, unknown>;
      const winners = d.winners ?? [];
      return { ...d, totalWinners: winners.length, winners: winners.slice(0, n) };
    },
  },
  {
    name: "get_snake_leaderboard",
    title: "Snake game leaderboard",
    description: "Seeker Tracker Snake leaderboard (all-time, weekly or daily).",
    inputSchema: {
      type: "object",
      properties: {
        period: snakePeriod.schema("all"),
        limit: { type: "integer", minimum: 5, maximum: 50, default: 10 },
      },
      additionalProperties: false,
    },
    annotations: ro(true),
    run: async (a) => {
      const period = snakePeriod.read(a, "period", "all");
      const limit = int(a, "limit", 10, 5, 50);
      const d = (await callRoute(snakeGET, "/api/snake/leaderboard", { period, limit })) as { leaderboard?: unknown[] } & Record<string, unknown>;
      return { ...d, leaderboard: (d.leaderboard ?? []).slice(0, limit) };
    },
  },
  {
    name: "get_seeker_fund",
    title: "Seeker fund stats",
    description: "Lifetime SOL fees and fund balance of the Seeker fund.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: ro(true),
    run: () => callRoute(fundGET, "/api/seeker-fund"),
  },
  {
    name: "get_site_health",
    title: "Seeker Tracker data health",
    description: "Liveness and indexed SeekerID domain count of the Seeker Tracker backend.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: ro(),
    run: () => callRoute(healthGET, "/api/health"),
  },
]);

export const MCP_TOOL_LIST = TOOLS.map((t) => ({
  name: t.name,
  title: t.title,
  description: t.description,
  inputSchema: t.inputSchema,
  annotations: t.annotations,
}));

// ─── JSON-RPC dispatch ───

const MAX_RESULT_CHARS = 60_000;

function ok(id: JsonRpcId | undefined, result: unknown) {
  return { jsonrpc: "2.0" as const, id: id ?? null, result };
}
function err(id: JsonRpcId | undefined, code: number, message: string, data?: unknown) {
  return { jsonrpc: "2.0" as const, id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

async function runTool(name: string, rawArgs: unknown): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw Object.assign(new Error(`Unknown tool: ${name}`), { rpcCode: -32602 });
  if (rawArgs != null && (typeof rawArgs !== "object" || Array.isArray(rawArgs))) {
    throw Object.assign(new Error("arguments must be an object"), { rpcCode: -32602 });
  }
  const args = (rawArgs ?? {}) as Args;
  try {
    const out = await tool.run(args);
    let text = JSON.stringify(out);
    if (text.length > MAX_RESULT_CHARS) {
      text = JSON.stringify({
        truncated: true,
        note: "Result too large; use a smaller limit or narrower filters.",
        preview: text.slice(0, MAX_RESULT_CHARS - 200),
      });
    }
    return { content: [{ type: "text", text }] };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!(e instanceof ToolInputError)) console.error(`mcp tool ${name} failed`, e);
    return { content: [{ type: "text", text: msg }], isError: true };
  }
}

async function handleMessage(msg: JsonRpcRequest) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    // A response object from the client, or garbage.
    if (msg && typeof msg === "object" && "result" in msg) return null;
    return err((msg as JsonRpcRequest)?.id, -32600, "Invalid Request");
  }
  const isNotification = msg.id === undefined;
  const { method, params } = msg;

  if (isNotification) return null; // notifications/initialized, notifications/cancelled, …

  switch (method) {
    case "initialize": {
      const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0];
      return ok(msg.id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: MCP_SERVER_INFO,
        instructions: MCP_INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(msg.id, {});
    case "tools/list":
      return ok(msg.id, { tools: MCP_TOOL_LIST });
    case "tools/call": {
      const name = params?.name;
      if (typeof name !== "string") return err(msg.id, -32602, "Missing tool name");
      try {
        return ok(msg.id, await runTool(name, params?.arguments));
      } catch (e) {
        const code = (e as { rpcCode?: number }).rpcCode ?? -32603;
        return err(msg.id, code, e instanceof Error ? e.message : "Internal error");
      }
    }
    case "resources/list":
      return ok(msg.id, { resources: [] });
    case "resources/templates/list":
      return ok(msg.id, { resourceTemplates: [] });
    case "prompts/list":
      return ok(msg.id, { prompts: [] });
    default:
      return err(msg.id, -32601, `Method not found: ${method}`);
  }
}

export const MCP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, X-Requested-With, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...MCP_CORS_HEADERS,
      ...extra,
    },
  });
}

export function mcpInfo() {
  return {
    ...MCP_SERVER_INFO,
    description: MCP_INSTRUCTIONS,
    transport: "streamable-http",
    endpoint: `${SITE_ORIGIN}/mcp`,
    auth: "none",
    readOnly: true,
    protocolVersions: MCP_PROTOCOL_VERSIONS,
    docs: `${SITE_ORIGIN}/mcp-docs`,
    tools: MCP_TOOL_LIST.map((t) => ({ name: t.name, description: t.description })),
  };
}

export async function handleMcpPost(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(err(null, -32700, "Parse error: body must be JSON"), 400);
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0) return json(err(null, -32600, "Invalid Request: empty batch"), 400);
    if (payload.length > 20) return json(err(null, -32600, "Batch too large (max 20)"), 400);
    const results = (await Promise.all(payload.map((m) => handleMessage(m as JsonRpcRequest)))).filter(
      (r) => r !== null
    );
    if (results.length === 0) return new Response(null, { status: 202, headers: MCP_CORS_HEADERS });
    return json(results);
  }

  const result = await handleMessage(payload as JsonRpcRequest);
  if (result === null) return new Response(null, { status: 202, headers: MCP_CORS_HEADERS });
  return json(result);
}

export function handleMcpGet(request: Request): Response {
  const accept = request.headers.get("accept") || "";
  // Clients probing for a server->client SSE stream: we are stateless, so none is offered.
  if (accept.includes("text/event-stream") && !accept.includes("application/json") && !accept.includes("text/html")) {
    return new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS", ...MCP_CORS_HEADERS } });
  }
  return json(mcpInfo(), 200, { "Cache-Control": "public, max-age=300" });
}

export function handleMcpOptions(): Response {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export function handleMcpUnsupported(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET, POST, OPTIONS", ...MCP_CORS_HEADERS } });
}
