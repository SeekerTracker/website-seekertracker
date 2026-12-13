import assert from "node:assert/strict";
import { test } from "node:test";
import { PUBLIC_ENDPOINTS, buildOpenApiSpec } from "./publicApi.ts";

test("OpenAPI covers every PUBLIC_ENDPOINTS path and method", () => {
  const spec = buildOpenApiSpec() as {
    paths: Record<string, Record<string, unknown>>;
  };
  const missing: string[] = [];
  for (const endpoint of PUBLIC_ENDPOINTS) {
    const ops = spec.paths[endpoint.path];
    if (!ops) {
      missing.push(endpoint.path);
      continue;
    }
    for (const method of endpoint.methods) {
      if (!ops[method.toLowerCase()]) missing.push(`${method} ${endpoint.path}`);
    }
  }
  assert.deepEqual(
    missing,
    [],
    "PUBLIC_ENDPOINTS is the source for OpenAPI coverage. Hand-written operations stay; buildOpenApiSpec fills the rest. Do not keep a second path list. Missing: " +
      missing.join(", "),
  );

  const priceGet = spec.paths["/api/price"]?.get as { operationId?: string } | undefined;
  assert.equal(
    priceGet?.operationId,
    "getPrices",
    "Filling missing OpenAPI paths must not replace hand-written operations.",
  );
});
