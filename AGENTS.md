# Agents

One command checks the repo:

```bash
npm install
npm run verify
```

`.npmrc` sets `legacy-peer-deps` so install succeeds with the pinned Next and OpenNext versions.

That is `typecheck`, then `lint`, then `test`, then `build`. Do not add a second check script.

## Origins

Import `absoluteUrl`, `SITE_ORIGIN`, or `siteUserAgent` from `app/(utils)/lib/site.ts`. The production host string lives only in `app/(utils)/lib/site-origin.mjs`. Cron workers import `CANONICAL_ORIGIN` from that module. `npm test` fails if another `.ts`, `.tsx`, `.js`, or `.mjs` file pastes the origin.

## Routes

- A new `page.tsx` must be added to `SITEMAP_PATHS` in `app/(utils)/lib/sitemapPaths.mjs`, or to `SITEMAP_OMIT` with a reason.
- A new `app/api/**/route.ts` must be added to `PUBLIC_ENDPOINTS` or `PRIVATE_API_PREFIXES` in `app/(utils)/lib/apiSurface.mjs`. OpenAPI stubs are generated from the public list. Private prefixes must also be named in `skills/seekertracker/SKILL.md` and `skills/seekertracker/references/api.md`.

## Types

Do not write `any`. Name the value. dApp catalog JSON is `CatalogPayload` in `app/(pages)/apps/AppsClient.tsx`. The `DOWNLOADS` R2 binding is `getDownloadsBucket()` in `app/(utils)/lib/downloadsBucket.ts`.

React compiler hook rules (`set-state-in-effect`, `refs`, `immutability`) warn on existing client pages. Leave them as warnings.
