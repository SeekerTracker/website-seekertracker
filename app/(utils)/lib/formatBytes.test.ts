import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  DAPP_CATALOG_APP_FIELDS,
  DAPP_DETAIL_RELEASE_FIELDS,
} from "./dappStoreQuery.ts";
import { formatBytes, releaseApkSize } from "./formatBytes.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("formatBytes", () => {
  it("returns null for unknown sizes", () => {
    assert.equal(formatBytes(null), null);
    assert.equal(formatBytes(undefined), null);
    assert.equal(formatBytes(0), null);
    assert.equal(formatBytes(-1), null);
  });

  it("formats the sizes the dApp UI shows", () => {
    assert.equal(formatBytes(240_000), "240 KB");
    assert.equal(formatBytes(13_900_000), "13.9 MB");
    assert.equal(formatBytes(569_000_000), "569 MB");
    assert.equal(formatBytes(1_200_000_000), "1.2 GB");
  });
});

describe("releaseApkSize", () => {
  it("prefers apkSize, then the install file size, then files[] install purpose", () => {
    assert.equal(releaseApkSize({ apkSize: 42, installFile: { size: 99 } }), 42);
    assert.equal(releaseApkSize({ installFile: { size: 99 } }), 99);
    assert.equal(
      releaseApkSize({
        files: [
          { purpose: "icon", size: 10 },
          { purpose: "install", size: 77 },
        ],
      }),
      77
    );
  });

  it("returns null when every source is missing or non-positive", () => {
    assert.equal(releaseApkSize(null), null);
    assert.equal(releaseApkSize({ apkSize: 0, installFile: { size: -3 } }), null);
  });
});

describe("shared dApp Store queries", () => {
  it("catalog and detail field lists both request install size", () => {
    for (const fields of [DAPP_CATALOG_APP_FIELDS, DAPP_DETAIL_RELEASE_FIELDS]) {
      assert.match(fields, /installFile \{ uri size \}/);
      assert.match(fields, /files \{ uri size purpose \}/);
    }
  });
});

describe("agent skill", () => {
  it("documents lastRelease.apkSize so /api/dappstore consumers see the new field", () => {
    const api = readFileSync(join(root, "skills/seekertracker/references/api.md"), "utf8");
    assert.match(
      api,
      /apkSize/,
      "Add lastRelease.apkSize (bytes) to skills/seekertracker/references/api.md next to /api/dappstore."
    );
  });
});
