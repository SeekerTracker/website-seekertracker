/**
 * Solana Mobile dApp Store catalog fetch + per-app lookup.
 * Explore is paged until every category reports no next page (or an empty/short page).
 * A hard cap and optional time budget stop a run without treating it as complete.
 */

export const DAPPSTORE_API = "https://dappstore.solanamobile.com/graphql";
export const DAPPSTORE_SC = `{locale: "en-US", platformSdk: 34, pixelDensity: 480, model: "SEEKER"}`;
export const PAGE_SIZE = 20;
/** Safety cap well above current category sizes (Games is ~41 pages). */
export const MAX_PAGES = 200;
export const PARALLEL = 5;

export const DAPP_CATALOG_APP_FIELDS = `
    androidPackage
    rating {
        rating
        reviewsByRating
    }
    lastRelease(systemContext: ${DAPPSTORE_SC}) {
        displayName
        subtitle
        description
        updatedOn
        newInVersion
        privacyPolicyUrl
        icon { uri }
        publisherDetails { name website supportEmail }
        androidDetails { version versionCode minSdk }
        installFile { uri size }
        files { uri size purpose }
    }
`;

export interface DAppNode {
  androidPackage: string;
  [key: string]: unknown;
}

export interface CategoryBucket {
  category: { id: string; name: string };
  dApps: { edges: Array<{ node: DAppNode }> };
}

type ExploreUnitEdge = {
  node: {
    __typename: string;
    category?: { id: string; name: string };
    dApps?: {
      pageInfo?: { hasNextPage?: boolean | null } | null;
      edges?: Array<{ node: DAppNode }>;
    };
  };
};

export type CatalogFetchResult = {
  categories: CategoryBucket[];
  pagesOk: number;
  lastError: string | null;
  complete: boolean;
};

export type StoreLookup = "found" | "missing" | "error";

export type RemovalAction = "restore" | "remove" | "keep";

const STORE_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent":
    "SeekerTracker/1.0 (+https://seekertracker.com; dApp catalog mirror)",
  Origin: "https://seekertracker.com",
  Referer: "https://seekertracker.com/dapps",
};

export function exploreQuery(after?: string): string {
  const afterArg = after ? `, after: "${after}"` : "";
  return `query {
        explore {
            units(systemContext: ${DAPPSTORE_SC}) {
                edges {
                    node {
                        __typename
                        ... on DAppsByCategoryUnit {
                            category { id name }
                            dApps(systemContext: ${DAPPSTORE_SC}, first: ${PAGE_SIZE}${afterArg}) {
                                pageInfo { hasNextPage }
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

export function packageQuery(androidPackage: string): string {
  const pkg = androidPackage.replace(/"/g, '\\"');
  return `query {
    dAppByAndroidPackage(systemContext: ${DAPPSTORE_SC}, androidPackage: "${pkg}") {
      ${DAPP_CATALOG_APP_FIELDS}
    }
  }`;
}

export async function fetchFromDAppStore(query: string): Promise<{
  data?: unknown;
  errors?: Array<{ message?: string }>;
}> {
  const response = await fetch(DAPPSTORE_API, {
    method: "POST",
    headers: STORE_HEADERS,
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

/** True when this category page is the last one according to the official API. */
export function categoryPageExhausted(
  edges: unknown[] | undefined,
  hasNextPage: boolean | null | undefined,
  pageSize = PAGE_SIZE
): boolean {
  if (hasNextPage === false) return true;
  if (hasNextPage === true) return false;
  const n = edges?.length ?? 0;
  return n === 0 || n < pageSize;
}

/**
 * Decide what to do with a package that was not in this catalog pass.
 * Removals require a complete sync and a direct lookup that confirms the app is gone.
 */
export function decideUnseenAppAction(
  complete: boolean,
  lookup: StoreLookup
): RemovalAction {
  if (lookup === "found") return "restore";
  if (!complete) return "keep";
  if (lookup === "missing") return "remove";
  return "keep";
}

export function mergeExplorePage(
  categoryMap: Map<string, CategoryBucket>,
  units: ExploreUnitEdge[]
): { newApps: number; exhausted: string[] } {
  const newlyExhausted: string[] = [];
  let newApps = 0;

  for (const edge of units) {
    const node = edge.node;
    if (node.__typename !== "DAppsByCategoryUnit") continue;
    const catId = node.category?.id;
    if (!catId || !node.category) continue;
    const apps = node.dApps?.edges || [];

    if (!categoryMap.has(catId)) {
      categoryMap.set(catId, {
        category: node.category,
        dApps: { edges: [] },
      });
    }

    const existing = categoryMap.get(catId)!;
    const existingPackages = new Set(
      existing.dApps.edges.map((e) => e.node.androidPackage)
    );

    for (const appEdge of apps) {
      const pkg = appEdge.node?.androidPackage;
      if (!pkg || existingPackages.has(pkg)) continue;
      existing.dApps.edges.push(appEdge);
      existingPackages.add(pkg);
      newApps++;
    }

    if (categoryPageExhausted(apps, node.dApps?.pageInfo?.hasNextPage)) {
      newlyExhausted.push(catId);
    }
  }

  return { newApps, exhausted: newlyExhausted };
}

function unitsFromPayload(data: unknown): ExploreUnitEdge[] {
  return (
    (
      data as {
        explore?: { units?: { edges?: ExploreUnitEdge[] } };
      } | null
    )?.explore?.units?.edges || []
  );
}

async function fetchExplorePage(page: number): Promise<{
  page: number;
  error: string | null;
  units: ExploreUnitEdge[];
}> {
  const after = page === 0 ? undefined : String(page * PAGE_SIZE);
  try {
    const payload = await fetchFromDAppStore(exploreQuery(after));
    if (payload.errors?.length) {
      return {
        page,
        error: payload.errors.map((e) => e.message).join("; "),
        units: [],
      };
    }
    return { page, error: null, units: unitsFromPayload(payload.data) };
  } catch (e) {
    return {
      page,
      error: e instanceof Error ? e.message : String(e),
      units: [],
    };
  }
}

/**
 * Page every category until the official API says there is no next page.
 * `complete` is true only when every discovered category was exhausted
 * without hitting the time budget, a fetch error, or MAX_PAGES.
 */
export async function fetchAllDapps(
  deadline?: number
): Promise<CatalogFetchResult> {
  const categoryMap = new Map<string, CategoryBucket>();
  const exhausted = new Set<string>();
  let lastError: string | null = null;
  let pagesOk = 0;
  let complete = false;
  let hitCap = false;

  const applyPage = (units: ExploreUnitEdge[]) => {
    const m = mergeExplorePage(categoryMap, units);
    m.exhausted.forEach((id) => exhausted.add(id));
    return m;
  };

  const allExhausted = () =>
    categoryMap.size > 0 &&
    [...categoryMap.keys()].every((id) => exhausted.has(id));

  for (let start = 0; start < MAX_PAGES; start += PARALLEL) {
    if (deadline != null && Date.now() > deadline) {
      lastError = lastError || "time budget exceeded";
      break;
    }

    const pageIndexes = Array.from(
      { length: PARALLEL },
      (_, i) => start + i
    ).filter((p) => p < MAX_PAGES);

    const results = await Promise.all(pageIndexes.map((page) => fetchExplorePage(page)));

    for (const r of results.sort((a, b) => a.page - b.page)) {
      if (r.error) {
        lastError = r.error;
        continue;
      }
      pagesOk++;
      if (!r.units.length) {
        // Empty explore payload: treat remaining categories as exhausted only
        // when this is a later page (page 0 empty is a failed catalog).
        if (r.page > 0) {
          for (const id of categoryMap.keys()) exhausted.add(id);
        }
        continue;
      }
      applyPage(r.units);
    }

    if (start === 0 && categoryMap.size === 0) {
      lastError = lastError || "empty explore.units.edges";
      break;
    }

    if (allExhausted()) {
      complete = lastError == null;
      break;
    }

    if (start + PARALLEL >= MAX_PAGES) {
      hitCap = true;
    }
  }

  if (!complete && hitCap && !lastError) {
    lastError = "page cap reached";
  }
  if (!complete && !lastError && categoryMap.size > 0) {
    lastError = "catalog sync incomplete";
  }

  return {
    categories: Array.from(categoryMap.values()),
    pagesOk,
    lastError,
    complete,
  };
}

/** Direct official-store lookup used before marking an app removed. */
export async function lookupStorePackage(
  androidPackage: string
): Promise<StoreLookup> {
  try {
    const payload = await fetchFromDAppStore(packageQuery(androidPackage));
    const data = payload.data as
      | { dAppByAndroidPackage?: { androidPackage?: string } | null }
      | null
      | undefined;
    const app = data?.dAppByAndroidPackage;
    if (app?.androidPackage) return "found";
    // Official API returns data.dAppByAndroidPackage = null (often with a generic
    // GraphQL error) when the package is not in the store.
    if (data && "dAppByAndroidPackage" in data && app == null) return "missing";
    if (payload.errors?.length) return "error";
    return "error";
  } catch {
    return "error";
  }
}

export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }
  );
  await Promise.all(workers);
  return out;
}
