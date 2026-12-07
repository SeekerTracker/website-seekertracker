/**
 * Canonical production origin.
 *
 * This is the only executable file allowed to contain that URL.
 * App code imports absoluteUrl / SITE_ORIGIN from app/(utils)/lib/site.ts.
 * scripts/check-inventory.test.mjs rejects a second copy.
 */

export const CANONICAL_ORIGIN = "https://seekertracker.com";

function stripTrailingSlash(url) {
  return url.replace(/\/$/, "");
}

/** Apex origin. NEXT_PUBLIC_SITE_URL overrides this for previews. */
export const SITE_ORIGIN = stripTrailingSlash(
  process.env.NEXT_PUBLIC_SITE_URL || CANONICAL_ORIGIN
);

/** @param {string} [path] */
export function absoluteUrl(path = "") {
  if (!path) return SITE_ORIGIN;
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_ORIGIN}${suffix}`;
}

/** @param {string} [note] */
export function siteUserAgent(note) {
  return note
    ? `SeekerTracker/1.0 (+${SITE_ORIGIN}; ${note})`
    : `SeekerTracker/1.0 (+${SITE_ORIGIN})`;
}
