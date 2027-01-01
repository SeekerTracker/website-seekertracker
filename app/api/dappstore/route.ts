import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  getDappByPackage,
  getLastDappSync,
  listDappsAsExplore,
  syncDappsFromCategories,
  type DappStatus,
  type UpstreamCategory,
} from "app/(utils)/lib/dappStore";
import {
  DAPP_CATALOG_APP_FIELDS,
  DAPPSTORE_SC as SC,
  fetchAllDapps,
  fetchFromDAppStore,
  packageQuery,
  type CategoryBucket,
  type DAppNode,
} from "app/(utils)/lib/dappStoreCatalog";
import { getTurso, hasTurso } from "app/(utils)/lib/turso";
import { releaseApkSize } from "app/(utils)/lib/formatBytes";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const R2_KEY = "cache/dappstore-explore.json";

// In-memory (per isolate) — only non-empty success
const MEM_TTL_MS = 15 * 60 * 1000;
// R2 durable cache — survives cold starts
const R2_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
// Re-sync Turso from upstream if last sync older than this
const TURSO_STALE_MS = 60 * 60 * 1000; // 1 hour
const FETCH_BUDGET_MS = 45_000;

interface CacheEntry {
  data: unknown;
  timestamp: number;
}

const memCache: Map<string, CacheEntry> = new Map();

function getSearchQuery(searchText: string) {
  const sanitized = searchText.replace(/"/g, '\\"').replace(/\n/g, " ");
  return `query { search { results(systemContext: ${SC}, searchText: "${sanitized}", first: 25) { __typename ... on DAppsUnit { dApps { edges { node { ${DAPP_CATALOG_APP_FIELDS} } } } } } } }`;
}

function buildExploreResponse(categories: CategoryBucket[]) {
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

/** Ensure every dApp node exposes lastRelease.apkSize (bytes) like the Turso shape. */
function withApkSize<T>(body: T): T {
  const addSize = (node: unknown) => {
    const rel = (node as { lastRelease?: Record<string, unknown> | null } | null)?.lastRelease;
    if (rel && typeof rel === "object" && rel.apkSize === undefined) {
      rel.apkSize = releaseApkSize(rel as Parameters<typeof releaseApkSize>[0]);
    }
  };
  const b = body as {
    app?: unknown;
    data?: {
      explore?: { units?: { edges?: Array<{ node?: { dApps?: { edges?: Array<{ node?: unknown }> } } }> } };
      search?: { results?: { dApps?: { edges?: Array<{ node?: unknown }> } } };
    };
  };
  if (b?.app) addSize(b.app);
  for (const u of b?.data?.explore?.units?.edges ?? []) {
    for (const e of u?.node?.dApps?.edges ?? []) addSize(e?.node);
  }
  for (const e of b?.data?.search?.results?.dApps?.edges ?? []) addSize(e?.node);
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
        const data = await fetchFromDAppStore(packageQuery(packageName));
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
    const { categories, pagesOk, lastError, complete } = await fetchAllDapps(deadline);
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
        await syncDappsFromCategories(categories as UpstreamCategory[], getTurso(), {
          complete,
        });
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
    const r2Ok = complete ? await writeR2Catalog(responseData) : false;

    return jsonOk({
      ...responseData,
      cached: false,
      pagesOk,
      complete,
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
      const { categories, lastError, complete } = await fetchAllDapps(
        Date.now() + FETCH_BUDGET_MS
      );
      const body = buildExploreResponse(categories);
      if (body.totalApps > 0) {
        memCache.set("explore:active", { data: body, timestamp: Date.now() });
        if (complete) await writeR2Catalog(body);
        if (hasTurso()) {
          await syncDappsFromCategories(
            categories as UpstreamCategory[],
            getTurso(),
            { complete }
          );
        }
        if (!complete) {
          console.error("background refresh incomplete", lastError);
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
