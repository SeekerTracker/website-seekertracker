import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  categoryPageExhausted,
  decideUnseenAppAction,
  mergeExplorePage,
  PAGE_SIZE,
  type CategoryBucket,
} from "./dappStoreCatalog.ts";

describe("categoryPageExhausted", () => {
  it("keeps paging while the official API reports a next page", () => {
    const full = Array.from({ length: PAGE_SIZE }, (_, i) => i);
    assert.equal(categoryPageExhausted(full, true), false);
  });

  it("stops when hasNextPage is false even if the page is full", () => {
    const full = Array.from({ length: PAGE_SIZE }, (_, i) => i);
    assert.equal(categoryPageExhausted(full, false), true);
  });

  it("falls back to an empty or short page when pageInfo is absent", () => {
    assert.equal(categoryPageExhausted([], undefined), true);
    assert.equal(categoryPageExhausted([1, 2], null), true);
    assert.equal(
      categoryPageExhausted(Array.from({ length: PAGE_SIZE }, (_, i) => i), undefined),
      false
    );
  });
});

describe("mergeExplorePage", () => {
  it("does not treat a full page as the end of a large category", () => {
    const map = new Map<string, CategoryBucket>();
    const edges = Array.from({ length: PAGE_SIZE }, (_, i) => ({
      node: { androidPackage: `game.${i}` },
    }));
    const result = mergeExplorePage(map, [
      {
        node: {
          __typename: "DAppsByCategoryUnit",
          category: { id: "games", name: "Games" },
          dApps: { pageInfo: { hasNextPage: true }, edges },
        },
      },
    ]);
    assert.equal(result.newApps, PAGE_SIZE);
    assert.deepEqual(result.exhausted, []);
    assert.equal(map.get("games")?.dApps.edges.length, PAGE_SIZE);
  });

  it("marks a category exhausted on the last official page", () => {
    const map = new Map<string, CategoryBucket>();
    mergeExplorePage(map, [
      {
        node: {
          __typename: "DAppsByCategoryUnit",
          category: { id: "games", name: "Games" },
          dApps: {
            pageInfo: { hasNextPage: true },
            edges: Array.from({ length: PAGE_SIZE }, (_, i) => ({
              node: { androidPackage: `game.${i}` },
            })),
          },
        },
      },
    ]);
    const last = mergeExplorePage(map, [
      {
        node: {
          __typename: "DAppsByCategoryUnit",
          category: { id: "games", name: "Games" },
          dApps: {
            pageInfo: { hasNextPage: false },
            edges: [{ node: { androidPackage: "fun.rks.run" } }],
          },
        },
      },
    ]);
    assert.deepEqual(last.exhausted, ["games"]);
    assert.equal(
      map.get("games")?.dApps.edges.some((e) => e.node.androidPackage === "fun.rks.run"),
      true
    );
  });
});

describe("decideUnseenAppAction", () => {
  it("never removes apps after a partial sync", () => {
    assert.equal(decideUnseenAppAction(false, "missing"), "keep");
    assert.equal(decideUnseenAppAction(false, "error"), "keep");
    assert.equal(decideUnseenAppAction(false, "found"), "restore");
  });

  it("removes only after a complete sync and a missing direct lookup", () => {
    assert.equal(decideUnseenAppAction(true, "missing"), "remove");
    assert.equal(decideUnseenAppAction(true, "found"), "restore");
    assert.equal(decideUnseenAppAction(true, "error"), "keep");
  });
});
