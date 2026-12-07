import type { MetadataRoute } from "next";
import { hasTurso, listDappPackages } from "app/(utils)/lib/dappStore";
import { SITEMAP_PATHS } from "app/(utils)/lib/sitemapPaths.mjs";
import { SITE_ORIGIN } from "app/(utils)/lib/site";

export const dynamic = "force-dynamic";
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticEntries: MetadataRoute.Sitemap = SITEMAP_PATHS.map(
    ({ path, changeFrequency, priority }) => ({
      url: `${SITE_ORIGIN}${path}`,
      lastModified: now,
      changeFrequency,
      priority,
    })
  );

  let appEntries: MetadataRoute.Sitemap = [];
  if (hasTurso()) {
    try {
      const packages = await listDappPackages("active");
      appEntries = packages.map((pkg) => ({
        url: `${SITE_ORIGIN}/dapps/${encodeURIComponent(pkg)}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));
    } catch (e) {
      console.error("[sitemap] dapp packages", e);
    }
  }

  return [...staticEntries, ...appEntries];
}
