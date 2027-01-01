#!/usr/bin/env node
/**
 * Re-check Seeker Tracker dApps currently marked removed against the official
 * Solana dApp Store. Restores any package that dAppByAndroidPackage still returns.
 * Does not mark new removals and does not change apps already active.
 *
 * Usage (from website-seekertracker root):
 *   node --env-file=.env.local scripts/reverify-removed-dapps.mjs
 *   # or with env already exported:
 *   node scripts/reverify-removed-dapps.mjs
 *
 * Dry run (lookup only, no Turso writes):
 *   DRY_RUN=1 node --env-file=.env.local scripts/reverify-removed-dapps.mjs
 *
 * Env: TURSO_DATABASE_URL (or TURSO_URL), TURSO_AUTH_TOKEN
 */
import { createClient } from "@libsql/client";

const DAPPSTORE_API = "https://dappstore.solanamobile.com/graphql";
const SC = `{locale: "en-US", platformSdk: 34, pixelDensity: 480, model: "SEEKER"}`;
const PARALLEL = 5;
const DRY_RUN = process.env.DRY_RUN === "1";

const url = (process.env.TURSO_DATABASE_URL || process.env.TURSO_URL || "").replace(
  /^http:\/\//,
  "https://"
);
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  console.error("Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN");
  process.exit(1);
}

const db = createClient({ url, authToken });

function packageQuery(androidPackage) {
  const pkg = String(androidPackage).replace(/"/g, '\\"');
  return `query {
    dAppByAndroidPackage(systemContext: ${SC}, androidPackage: "${pkg}") {
      androidPackage
    }
  }`;
}

async function lookup(androidPackage) {
  try {
    const res = await fetch(DAPPSTORE_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent":
          "SeekerTracker/1.0 (+https://seekertracker.com; dApp catalog mirror)",
        Origin: "https://seekertracker.com",
        Referer: "https://seekertracker.com/dapps",
      },
      body: JSON.stringify({ query: packageQuery(androidPackage) }),
    });
    if (!res.ok) return "error";
    const payload = await res.json();
    if (payload?.data?.dAppByAndroidPackage?.androidPackage) return "found";
    if (payload?.data && "dAppByAndroidPackage" in payload.data && payload.data.dAppByAndroidPackage == null) {
      return "missing";
    }
    return "error";
  } catch {
    return "error";
  }
}

async function mapPool(items, concurrency, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

const listed = await db.execute(
  `SELECT android_package FROM seeker_dapps WHERE status = 'removed'`
);
const packages = listed.rows.map((r) => String(r.android_package));
console.log(`removed packages: ${packages.length}${DRY_RUN ? " (dry run)" : ""}`);

const now = new Date().toISOString();
let restored = 0;
let stillRemoved = 0;
let errors = 0;

const results = await mapPool(packages, PARALLEL, async (pkg) => ({
  pkg,
  lookup: await lookup(pkg),
}));

for (const row of results) {
  if (row.lookup === "found") {
    console.log(`restore ${row.pkg}`);
    if (!DRY_RUN) {
      await db.execute({
        sql: `UPDATE seeker_dapps
              SET status = 'active', removed_at = NULL, last_seen_at = ?
              WHERE android_package = ?`,
        args: [now, row.pkg],
      });
    }
    restored++;
  } else if (row.lookup === "missing") {
    stillRemoved++;
  } else {
    console.error(`lookup error ${row.pkg}`);
    errors++;
  }
}

console.log(
  JSON.stringify({ checked: packages.length, restored, stillRemoved, errors, dryRun: DRY_RUN })
);
