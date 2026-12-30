import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  getDappByPackage,
  getLastDappSync,
  listDappsAsExplore,
  syncDappsFromCategories,
  type DappStatus,
  type UpstreamCategory,
} from "app/(utils)/lib/dappStore";
import { getTurso, hasTurso } from "app/(utils)/lib/turso";
import {
  DAPP_CATALOG_APP_FIELDS,
  DAPPSTORE_GRAPHQL_URL,
  DAPPSTORE_SYSTEM_CONTEXT,
} from "app/(utils)/lib/dappStoreQuery";
import { apkSizeSourceFromUnknown, releaseApkSize } from "app/(utils)/lib/formatBytes";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAPPSTORE_API = DAPPSTORE_GRAPHQL_URL;
const SC = DAPPSTORE_SYSTEM_CONTEXT;
const R2_KEY = "cache/dappstore-explore.json";

// In-memory (per isolate) — only non-empty success
const MEM_TTL_MS = 15 * 60 * 1000;
// R2 durable cache — survives cold starts
const R2_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
// Re-sync Turso from upstream if last sync older than this
const TURSO_STALE_MS = 60 * 60 * 1000; // 1 hour
const FETCH_BUDGET_MS = 22_000;
const PAGE_SIZE = 20;
const MAX_PAGES = 30;
const PARALLEL = 5;

interface CacheEntry {
  data: unknown;
  timestamp: number;
}

const memCache: Map<string, CacheEntry> = new Map();


function getExploreQuery(after?: string): string {
  const afterArg = after ? `, after: "${after}"` : "";
  return `query {
        explore {
            units(systemContext: ${SC}) {
                edges {
                    node {
                        __typename
                        ... on DAppsByCategoryUnit {
                            category { id name }
                            dApps(systemContext: ${SC}, first: ${PAGE_SIZE}${afterArg}) {
                                edges {
                                    node { ${DAPP_CATALOG_APP_FIELDS} }
                                }
                            }
                        }
                    }
                }
            }
        }
    }`;
}

function getSearchQuery(searchText: string) {
  const sanitized = searchText.replace(/"/g, '\\"').replace(/\n/g, " ");
  return `query { search { results(systemContext: ${SC}, searchText: "${sanitized}", first: 25) { __typename ... on DAppsUnit { dApps { edges { node { ${DAPP_CATALOG_APP_FIELDS} } } } } } } }`;
}

function getPackageQuery(androidPackage: string) {
  const pkg = androidPackage.replace(/"/g, '\\"');
  return `query {
    dAppByAndroidPackage(systemContext: ${SC}, androidPackage: "${pkg}") {
      ${DAPP_CATALOG_APP_FIELDS}
    }
  }`;
}

async function fetchFromDAppStore(query: string): Promise<{
  data?: unknown;
  errors?: Array<{ message?: string }>;
}> {
  const response = await fetch(DAPPSTORE_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent":
        "SeekerTracker/1.0 (+https://seekertracker.com; dApp catalog mirror)",
      Origin: "https://seekertracker.com",
      Referer: "https://seekertracker.com/dapps",
    },
    body: JSON.stringify({ query }),
    cache: "no-store",
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`dApp Store HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  try {
    return JSON.parse(text) as {
      data?: unknown;
      errors?: Array<{ message?: string }>;
    };
  } catch {
    throw new Error(`dApp Store non-JSON: ${text.slice(0, 200)}`);
  }
}

interface DAppNode {
  androidPackage: string;
  [key: string]: unknown;
}

interface CategoryUnit {
  category: { id: string; name: string };
  dApps: { edges: Array<{ node: DAppNode }> };
}

type ExploreUnitEdge = {
  node: { __typename: string } & Partial<CategoryUnit>;
};

function mergePage(
  categoryMap: Map<
    string,
    {
      category: { id: string; name: string };
      dApps: { edges: Array<{ node: DAppNode }> };
    }
  >,
  units: ExploreUnitEdge[]
): { newApps: number; exhausted: string[] } {
  const newlyExhausted: string[] = [];
  let newApps = 0;

  for (const edge of units) {
    const node = edge.node;
    if (node.__typename !== "DAppsByCategoryUnit") continue;
    const catId = node.category!.id;
    const apps = node.dApps!.edges;

    if (!categoryMap.has(catId)) {
      categoryMap.set(catId, {
        category: node.category!,
        dApps: { edges: [] },
      });
    }

    const existing = categoryMap.get(catId)!;
    const existingPackages = new Set(
      existing.dApps.edges.map((e) => e.node.androidPackage)
    );

    for (const appEdge of apps) {
      if (!existingPackages.has(appEdge.node.androidPackage)) {
        existing.dApps.edges.push(appEdge);
        existingPackages.add(appEdge.node.androidPackage);
        newApps++;
      }
    }

    if (apps.length < PAGE_SIZE) {
      newlyExhausted.push(catId);
    }
  }

  return { newApps, exhausted: newlyExhausted };
}

async function fetchAllDapps(deadline: number) {
  const categoryMap = new Map<
    string,
    {
      category: { id: string; name: string };
      dApps: { edges: Array<{ node: DAppNode }> };
    }
  >();
  const exhausted = new Set<string>();
  let lastError: string | null = null;
  let pagesOk = 0;

  // Page 0 first (discover categories)
  try {
    const first = await fetchFromDAppStore(getExploreQuery(undefined));
    if (first.errors?.length) {
      lastError = first.errors.map((e) => e.message).join("; ");
      return { categories: [], pagesOk: 0, lastError };
    }
    const units =
      (
        first.data as {
          explore?: { units?: { edges?: ExploreUnitEdge[] } };
        } | null
      )?.explore?.units?.edges || [];
    if (!units.length) {
      return {
        categories: [],
        pagesOk: 0,
        lastError: "empty explore.units.edges",
      };
    }
    const m = mergePage(categoryMap, units);
    m.exhausted.forEach((id) => exhausted.add(id));
    pagesOk = 1;
  } catch (e) {
    return {
      categories: [],
      pagesOk: 0,
      lastError: e instanceof Error ? e.message : String(e),
    };
  }

  // Remaining pages in parallel batches (API uses offset-style `after`)
  for (let start = 1; start < MAX_PAGES; start += PARALLEL) {
    if (Date.now() > deadline) {
      lastError = lastError || "time budget exceeded";
      break;
    }

    const pageIndexes = Array.from(
      { length: PARALLEL },
      (_, i) => start + i
    ).filter((p) => p < MAX_PAGES);

    const results = await Promise.all(
      pageIndexes.map(async (page) => {
        try {
          const payload = await fetchFromDAppStore(
            getExploreQuery(String(page * PAGE_SIZE))
          );
          if (payload.errors?.length) {
            return {
              page,
              error: payload.errors.map((e) => e.message).join("; "),
              units: [] as ExploreUnitEdge[],
            };
          }
          const units =
            (
              payload.data as {
                explore?: { units?: { edges?: ExploreUnitEdge[] } };
              } | null
            )?.explore?.units?.edges || [];
          return { page, error: null as string | null, units };
        } catch (e) {
          return {
            page,
            error: e instanceof Error ? e.message : String(e),
            units: [] as ExploreUnitEdge[],
          };
        }
      })
    );

    let batchNew = 0;
    for (const r of results.sort((a, b) => a.page - b.page)) {
      if (r.error) {
        lastError = r.error;
        continue;
      }
      if (!r.units.length) continue;
      pagesOk++;
      const m = mergePage(categoryMap, r.units);
      batchNew += m.newApps;
      m.exhausted.forEach((id) => exhausted.add(id));
    }

    // No new apps across the batch → catalog complete
    if (batchNew === 0) break;
  }

  return {
    categories: Array.from(categoryMap.values()),
    pagesOk,
    lastError,
  };
}

function buildExploreResponse(
  categories: Array<{
    category: { id: string; name: string };
    dApps: { edges: Array<{ node: DAppNode }> };
  }>
) {
  const seen = new Set<string>();
  categories.forEach((cat) =>
    cat.dApps.edges.forEach((e) => seen.add(e.node.androidPackage))
  );

  return {
    data: {
      explore: {
        units: {
          edges: categories.map((cat) => ({
            node: { __typename: "DAppsByCategoryUnit", ...cat },
          })),
        },
      },
    },
    totalApps: seen.size,
  };
}

type R2Bucket = {
  get: (k: string) => Promise<{ text: () => Promise<string> } | null>;
  put: (
    k: string,
    v: string,
    opts?: { httpMetadata?: { contentType?: string } }
  ) => Promise<unknown>;
};

async function getR2(): Promise<R2Bucket | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((env as any).DOWNLOADS as R2Bucket) || null;
  } catch {
    return null;
  }
}

async function readR2Catalog(): Promise<{
  body: ReturnType<typeof buildExploreResponse>;
  timestamp: number;
} | null> {
  try {
    const bucket = await getR2();
    if (!bucket) return null;
    const obj = await bucket.get(R2_KEY);
    if (!obj) return null;
    const raw = await obj.text();
    const parsed = JSON.parse(raw) as {
      timestamp: number;
      body: ReturnType<typeof buildExploreResponse>;
    };
    if (!parsed?.body?.totalApps || parsed.body.totalApps < 50) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeR2Catalog(
  body: ReturnType<typeof buildExploreResponse>
): Promise<boolean> {
  try {
    const bucket = await getR2();
    if (!bucket) {
      console.error("dappstore R2: no DOWNLOADS binding");
      return false;
    }
    await bucket.put(
      R2_KEY,
      JSON.stringify({ timestamp: Date.now(), body }),
      { httpMetadata: { contentType: "application/json" } }
    );
    return true;
  } catch (e) {
    console.error("dappstore R2 write failed", e);
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function exploreUnits(body: Record<string, unknown>): unknown[] {
  const data = isRecord(body.data) ? body.data : null;
  const explore = data && isRecord(data.explore) ? data.explore : null;
  const units = explore && isRecord(explore.units) ? explore.units : null;
  return Array.isArray(units?.edges) ? units.edges : [];
}

function searchEdges(body: Record<string, unknown>): unknown[] {
  const data = isRecord(body.data) ? body.data : null;
  const search = data && isRecord(data.search) ? data.search : null;
  const results = search && isRecord(search.results) ? search.results : null;
  const dApps = results && isRecord(results.dApps) ? results.dApps : null;
  return Array.isArray(dApps?.edges) ? dApps.edges : [];
}

/** Ensure every dApp node exposes lastRelease.apkSize (bytes) like the Turso shape. */
function withApkSize<T>(body: T): T {
  const addSize = (node: unknown) => {
    if (!isRecord(node) || !isRecord(node.lastRelease)) return;
    const rel = node.lastRelease;
    if (rel.apkSize === undefined) {
      rel.apkSize = releaseApkSize(apkSizeSourceFromUnknown(rel));
    }
  };
  if (!isRecord(body)) return body;
  if (body.app) addSize(body.app);
  for (const unit of exploreUnits(body)) {
    if (!isRecord(unit) || !isRecord(unit.node) || !isRecord(unit.node.dApps)) continue;
    const edges = unit.node.dApps.edges;
    if (!Array.isArray(edges)) continue;
    for (const edge of edges) {
      if (isRecord(edge)) addSize(edge.node);
    }
  }
  for (const edge of searchEdges(body)) {
    if (isRecord(edge)) addSize(edge.node);
  }
  return body;
}

function jsonOk(data: object, opts?: { cacheSeconds?: number }) {
  withApkSize(data);
  const s = opts?.cacheSeconds ?? 300;
  return NextResponse.json(data, {
    headers: {
      // Browser + CF edge can reuse successful catalog
      "Cache-Control": `public, s-maxage=${s}, stale-while-revalidate=${s * 6}`,
    },
  });
}

function parseStatus(raw: string | null): DappStatus | "all" {
  if (raw === "removed" || raw === "all" || raw === "active") return raw;
  return "active";
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action") || "explore";
    const searchText = searchParams.get("q") || "";
    const packageName = searchParams.get("package") || "";
    const debug = searchParams.get("debug") === "1";
    const force = searchParams.get("refresh") === "1";
    const status = parseStatus(searchParams.get("status"));

    // ── Search (upstream; optional later Turso FTS) ──
    if (action === "search" && searchText) {
      const memKey = `search:${searchText}`;
      const mem = memCache.get(memKey);
      if (!force && mem && Date.now() - mem.timestamp < MEM_TTL_MS) {
        return jsonOk({ ...(mem.data as object), cached: true, cache: "memory" });
      }
      const data = await fetchFromDAppStore(getSearchQuery(searchText));
      if (data.errors?.length) {
        return NextResponse.json(
          {
            error: "dApp Store search failed",
            detail: data.errors.map((e) => e.message).join("; "),
          },
          { status: 502 }
        );
      }
      memCache.set(memKey, { data, timestamp: Date.now() });
      return jsonOk({ ...data, cached: false }, { cacheSeconds: 120 });
    }

    // ── Single package — Turso first, then GraphQL ──
    if (packageName) {
      if (hasTurso()) {
        try {
          const app = await getDappByPackage(packageName);
          if (app) {
            return jsonOk(
              { app, package: packageName, source: "turso" },
              { cacheSeconds: 120 }
            );
          }
        } catch (e) {
          console.error("turso package lookup", e);
        }
      }

      const memKey = `package:${packageName}`;
      const mem = memCache.get(memKey);
      if (!force && mem && Date.now() - mem.timestamp < MEM_TTL_MS) {
        return jsonOk({ ...(mem.data as object), cached: true, cache: "memory" });
      }

      try {
        const data = await fetchFromDAppStore(getPackageQuery(packageName));
        const app = (
          data.data as { dAppByAndroidPackage?: DAppNode } | null
        )?.dAppByAndroidPackage;
        if (app) {
          const responseData = { app, package: packageName, source: "upstream" };
          memCache.set(memKey, { data: responseData, timestamp: Date.now() });
          return jsonOk({ ...responseData, cached: false }, { cacheSeconds: 600 });
        }
      } catch (e) {
        console.error("package GraphQL failed", e);
      }

      return NextResponse.json(
        { error: "App not found", package: packageName },
        { status: 404 }
      );
    }

    // ── Full catalog — prefer Turso (active/removed/all) ──
    if (hasTurso() && !force) {
      try {
        const last = await getLastDappSync();
        const lastMs = last ? Date.parse(last) : 0;
        const stale =
          !lastMs || Date.now() - lastMs > TURSO_STALE_MS;

        const fromDb = await listDappsAsExplore(status);
        if (fromDb.totalApps > 0) {
          if (stale) void refreshCatalogInBackground();
          return jsonOk(
            {
              ...fromDb,
              cached: true,
              cache: "turso",
              statusFilter: status,
            },
            { cacheSeconds: status === "active" ? 120 : 60 }
          );
        }
        // Empty DB — fall through to upstream sync
      } catch (e) {
        console.error("turso list dapps", e);
      }
    }

    // ── Upstream explore (cold / force) + write Turso + R2 ──
    const memKey = `explore:${status}`;
    if (!force) {
      const mem = memCache.get(memKey);
      if (mem && Date.now() - mem.timestamp < MEM_TTL_MS) {
        const body = mem.data as { totalApps?: number };
        if ((body.totalApps ?? 0) > 0) {
          return jsonOk({
            ...(mem.data as object),
            cached: true,
            cache: "memory",
            cacheAge: Math.round((Date.now() - mem.timestamp) / 1000 / 60),
          });
        }
      }

      if (status === "active") {
        const r2 = await readR2Catalog();
        if (r2 && Date.now() - r2.timestamp < R2_TTL_MS) {
          memCache.set(memKey, { data: r2.body, timestamp: r2.timestamp });
          if (Date.now() - r2.timestamp > 30 * 60 * 1000) {
            void refreshCatalogInBackground();
          }
          return jsonOk({
            ...r2.body,
            cached: true,
            cache: "r2",
            cacheAge: Math.round((Date.now() - r2.timestamp) / 1000 / 60),
            statusFilter: status,
          });
        }
        if (r2 && r2.body.totalApps > 0) {
          void refreshCatalogInBackground();
          return jsonOk({
            ...r2.body,
            cached: true,
            cache: "r2-stale",
            cacheAge: Math.round((Date.now() - r2.timestamp) / 1000 / 60),
            statusFilter: status,
          });
        }
      }
    }

    const deadline = Date.now() + FETCH_BUDGET_MS;
    const { categories, pagesOk, lastError } = await fetchAllDapps(deadline);
    const responseData = buildExploreResponse(categories);

    if (responseData.totalApps === 0) {
      // Still try Turso (maybe removed-only request)
      if (hasTurso()) {
        try {
          const fromDb = await listDappsAsExplore(status);
          if (fromDb.totalApps > 0) {
            return jsonOk({ ...fromDb, cached: true, cache: "turso-fallback" });
          }
        } catch {
          /* ignore */
        }
      }
      return NextResponse.json(
        {
          ...responseData,
          cached: false,
          error: "Failed to fetch dApp catalog from Solana Mobile",
          detail: lastError,
          pagesOk,
          ...(debug ? { hint: "upstream empty or blocked from this edge" } : {}),
        },
        { status: 502 }
      );
    }

    // Persist to Turso so future loads are instant + removed tracking works
    if (hasTurso()) {
      try {
        await syncDappsFromCategories(categories as UpstreamCategory[], getTurso());
      } catch (e) {
        console.error("syncDappsFromCategories failed", e);
      }
    }

    // If client asked for removed/all, re-list from Turso after sync
    if (hasTurso() && status !== "active") {
      try {
        const fromDb = await listDappsAsExplore(status);
        return jsonOk({
          ...fromDb,
          cached: false,
          pagesOk,
          statusFilter: status,
        });
      } catch {
        /* fall through with live response */
      }
    }

    memCache.set(memKey, { data: responseData, timestamp: Date.now() });
    const r2Ok = await writeR2Catalog(responseData);

    return jsonOk({
      ...responseData,
      cached: false,
      pagesOk,
      r2: r2Ok,
      source: "upstream",
      statusFilter: status,
      ...(debug ? { detail: lastError } : {}),
    });
  } catch (error) {
    console.error("dApp Store API error:", error);
    if (hasTurso()) {
      try {
        const status = parseStatus(
          new URL(request.url).searchParams.get("status")
        );
        const fromDb = await listDappsAsExplore(status);
        if (fromDb.totalApps > 0) {
          return jsonOk({
            ...fromDb,
            cached: true,
            cache: "turso-error-fallback",
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      } catch {
        /* ignore */
      }
    }
    const r2 = await readR2Catalog();
    if (r2?.body?.totalApps) {
      return jsonOk({
        ...r2.body,
        cached: true,
        cache: "r2-fallback",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
    return NextResponse.json(
      {
        error: "Failed to fetch from dApp Store",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

let refreshInFlight: Promise<void> | null = null;

function refreshCatalogInBackground() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const { categories, lastError } = await fetchAllDapps(
        Date.now() + FETCH_BUDGET_MS
      );
      const body = buildExploreResponse(categories);
      if (body.totalApps > 0) {
        memCache.set("explore:active", { data: body, timestamp: Date.now() });
        await writeR2Catalog(body);
        if (hasTurso()) {
          await syncDappsFromCategories(
            categories as UpstreamCategory[],
            getTurso()
          );
        }
      } else {
        console.error("background refresh empty", lastError);
      }
    } catch (e) {
      console.error("background refresh failed", e);
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}
