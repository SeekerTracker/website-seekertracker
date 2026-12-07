import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  CANONICAL_ORIGIN,
  SITE_ORIGIN,
  absoluteUrl,
  siteUserAgent,
} from "../app/(utils)/lib/site-origin.mjs";
import {
  SITEMAP_EXTRAS,
  SITEMAP_OMIT,
  SITEMAP_PATHS,
} from "../app/(utils)/lib/sitemapPaths.mjs";
import {
  PRIVATE_API_PREFIXES,
  PUBLIC_ENDPOINTS,
  fillOpenApiPaths,
} from "../app/(utils)/lib/apiSurface.mjs";

const root = path.resolve(import.meta.dirname, "..");
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  ".open-next",
  ".wrangler",
  "coverage",
  ".brand-preview",
]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function rel(file) {
  return path.relative(root, file).split(path.sep).join("/");
}

function pageRoute(file) {
  let route = rel(file).replace(/^app\//, "");
  if (route === "page.tsx") return "";
  route = route.replace(/\/page\.tsx$/, "");
  route = route
    .split("/")
    .filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")))
    .join("/");
  return `/${route}`;
}

function apiRoute(file) {
  let route = rel(file).replace(/^app\/api/, "").replace(/\/route\.ts$/, "");
  if (!route) return "/api";
  const parts = route
    .split("/")
    .filter(Boolean)
    .flatMap((seg) => {
      if (seg.startsWith("[...")) return [];
      if (seg.startsWith("[") && seg.endsWith("]")) {
        return [`{${seg.slice(1, -1)}}`];
      }
      return [seg];
    });
  return parts.length ? `/api/${parts.join("/")}` : "/api";
}

function isPrivate(route) {
  return PRIVATE_API_PREFIXES.some(
    (prefix) => route === prefix || route.startsWith(`${prefix}/`)
  );
}

test("absoluteUrl joins the one production origin", () => {
  assert.equal(absoluteUrl(""), SITE_ORIGIN);
  assert.equal(absoluteUrl("/burn"), `${SITE_ORIGIN}/burn`);
  assert.equal(absoluteUrl("burn"), `${SITE_ORIGIN}/burn`);
  assert.equal(siteUserAgent(), `SeekerTracker/1.0 (+${SITE_ORIGIN})`);
  assert.equal(
    siteUserAgent("dApp detail"),
    `SeekerTracker/1.0 (+${SITE_ORIGIN}; dApp detail)`
  );
  assert.equal(new URL(CANONICAL_ORIGIN).protocol, "https:");
  assert.equal(SITE_ORIGIN.endsWith("/"), false);
});

test("production origin is written in one module", () => {
  const origin = CANONICAL_ORIGIN;
  const www = origin.replace("https://", "https://www.");
  const codeExt = new Set([".ts", ".tsx", ".js", ".mjs"]);
  const allowedCode = new Set(["app/(utils)/lib/site-origin.mjs"]);
  const textExt = new Set([
    ".ts",
    ".tsx",
    ".js",
    ".mjs",
    ".json",
    ".md",
    ".html",
    ".toml",
    ".txt",
    ".css",
  ]);
  const errors = [];
  for (const file of walk(root)) {
    const name = rel(file);
    const ext = path.extname(file);
    if (!textExt.has(ext)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (text.includes("\0")) continue;
    if (text.includes(www)) {
      errors.push(
        `${name} uses ${www}. The canonical host is apex. In TypeScript call absoluteUrl() from app/(utils)/lib/site.ts. In templates, use ${origin}.`
      );
    }
    if (!codeExt.has(ext) || allowedCode.has(name)) continue;
    if (text.includes(origin)) {
      errors.push(
        `${name} hardcodes the production origin. Import absoluteUrl, SITE_ORIGIN, or siteUserAgent from app/(utils)/lib/site.ts. The host string stays in app/(utils)/lib/site-origin.mjs. Cron workers import CANONICAL_ORIGIN from that module.`
      );
    }
  }
  assert.deepEqual(errors, []);
});

test("every page is in the sitemap or omitted with a reason", () => {
  const pages = walk(path.join(root, "app"))
    .map(rel)
    .filter((file) => file.endsWith("/page.tsx") || file === "app/page.tsx");
  const listed = new Set(SITEMAP_PATHS.map((entry) => entry.path));
  const errors = [];
  for (const file of pages) {
    const route = pageRoute(file);
    if (listed.has(route) || SITEMAP_OMIT[route]) continue;
    errors.push(
      `${file} is ${route || "/"} and is missing from SITEMAP_PATHS. Add it in app/(utils)/lib/sitemapPaths.mjs, or add "${route}" to SITEMAP_OMIT with a one-line reason if it must stay unlisted.`
    );
  }
  for (const [route, reason] of Object.entries(SITEMAP_OMIT)) {
    if (!reason.trim()) {
      errors.push(`SITEMAP_OMIT["${route}"] needs a reason.`);
    }
  }
  const pageRoutes = new Set(pages.map(pageRoute));
  const extras = new Map(SITEMAP_EXTRAS.map((extra) => [extra.path, extra]));
  for (const entry of SITEMAP_PATHS) {
    if (pageRoutes.has(entry.path)) continue;
    const extra = extras.get(entry.path);
    if (!extra) {
      errors.push(
        `SITEMAP_PATHS lists ${entry.path || "/"} but no page.tsx or SITEMAP_EXTRAS entry exists. Add the page, or add a SITEMAP_EXTRAS row whose source file exists.`
      );
      continue;
    }
    if (!extra.because.trim()) {
      errors.push(`SITEMAP_EXTRAS ${entry.path} needs a because.`);
    }
    if (!fs.existsSync(path.join(root, extra.source))) {
      errors.push(
        `SITEMAP_EXTRAS ${entry.path} points at ${extra.source}, which does not exist.`
      );
    }
  }
  assert.deepEqual(errors, []);
});

test("every API route is public or private", () => {
  const files = walk(path.join(root, "app/api"))
    .map(rel)
    .filter((file) => file.endsWith("/route.ts"));
  const routes = files.map((file) => ({ file, route: apiRoute(file) }));
  const publicPaths = new Set(PUBLIC_ENDPOINTS.map((endpoint) => endpoint.path));
  const errors = [];
  for (const { file, route } of routes) {
    if (isPrivate(route) || publicPaths.has(route)) continue;
    errors.push(
      `${file} is ${route} and is not classified. If agents may call it, add a PUBLIC_ENDPOINTS entry in app/(utils)/lib/apiSurface.mjs (OpenAPI stubs are filled from that list). If it must not get open CORS, add its prefix to PRIVATE_API_PREFIXES.`
    );
  }
  for (const endpoint of PUBLIC_ENDPOINTS) {
    if (isPrivate(endpoint.path)) {
      errors.push(
        `${endpoint.path} is both public and private. Keep it in only one list in app/(utils)/lib/apiSurface.mjs.`
      );
    }
    if (!endpoint.path.startsWith("/api")) {
      const source = `app${endpoint.path}/route.ts`;
      if (!fs.existsSync(path.join(root, source))) {
        errors.push(
          `PUBLIC_ENDPOINTS lists ${endpoint.path} but ${source} does not exist.`
        );
      }
      continue;
    }
    if (!routes.some((item) => item.route === endpoint.path)) {
      errors.push(
        `PUBLIC_ENDPOINTS lists ${endpoint.path} but no app/api route file maps to it.`
      );
    }
  }
  assert.deepEqual(errors, []);
});

test("OpenAPI spec is filled from PUBLIC_ENDPOINTS", () => {
  const source = fs.readFileSync(
    path.join(root, "app/(utils)/lib/publicApi.ts"),
    "utf8"
  );
  assert.match(
    source,
    /fillOpenApiPaths\(/,
    "buildOpenApiSpec must call fillOpenApiPaths so a new PUBLIC_ENDPOINTS row is not left out of /openapi.json."
  );
  const filled = fillOpenApiPaths({});
  const errors = [];
  for (const endpoint of PUBLIC_ENDPOINTS) {
    if (!endpoint.path.startsWith("/api")) continue;
    const ops = filled[endpoint.path];
    if (!ops) {
      errors.push(`fillOpenApiPaths dropped ${endpoint.path}.`);
      continue;
    }
    for (const method of endpoint.methods) {
      if (!ops[method.toLowerCase()]) {
        errors.push(
          `fillOpenApiPaths has no ${method} ${endpoint.path}. Add the method on the endpoint or teach the filler about it.`
        );
      }
    }
  }
  assert.deepEqual(errors, []);
});

test("skill docs only name real API routes, and name every private prefix", () => {
  const docs = [
    "skills/seekertracker/SKILL.md",
    "skills/seekertracker/references/api.md",
  ].map((file) => ({
    file,
    text: fs.readFileSync(path.join(root, file), "utf8"),
  }));
  const errors = [];
  const pathRe = /\/api(?:\/[A-Za-z0-9_{}.-]+|\*)*/g;
  for (const doc of docs) {
    const seen = new Set(doc.text.match(pathRe) ?? []);
    for (const raw of seen) {
      const route = raw.replace(/\/\*$/, "");
      if (isPrivate(route)) continue;
      if (PUBLIC_ENDPOINTS.some((endpoint) => endpoint.path === route)) continue;
      errors.push(
        `${doc.file} mentions ${raw}, which is not in PUBLIC_ENDPOINTS or PRIVATE_API_PREFIXES. Add the route in app/(utils)/lib/apiSurface.mjs, or stop advertising it.`
      );
    }
  }
  for (const prefix of PRIVATE_API_PREFIXES) {
    for (const doc of docs) {
      if (!doc.text.includes(prefix)) {
        errors.push(
          `${doc.file} does not mention private prefix ${prefix}. Add it to the "not public" list so agents do not call it.`
        );
      }
    }
  }
  assert.deepEqual(errors, []);
});
