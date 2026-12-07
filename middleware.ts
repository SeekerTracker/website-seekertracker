import { NextRequest, NextResponse } from "next/server";
import { CANONICAL_ORIGIN } from "app/(utils)/lib/site-origin.mjs";
import { isDiscoveryPath, isPublicCorsPath } from "app/(utils)/lib/publicApi";

const CANONICAL_HOST = new URL(CANONICAL_ORIGIN).host;

/**
 * 1) www → apex 301 (avoid duplicate indexing)
 * 2) Open CORS for public read APIs and discovery docs
 */
export function middleware(request: NextRequest) {
  const host = request.headers.get("host") || "";
  const { pathname } = request.nextUrl;

  // Canonical host: apex only. www is the same site, one hop earlier.
  if (host === `www.${CANONICAL_HOST}`) {
    const url = request.nextUrl.clone();
    url.host = CANONICAL_HOST;
    url.protocol = "https:";
    return NextResponse.redirect(url, 301);
  }

  if (!isPublicCorsPath(pathname)) {
    return NextResponse.next();
  }

  if (request.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 204,
      headers: corsHeaders(request),
    });
  }

  const response = NextResponse.next();
  const headers = corsHeaders(request);
  headers.forEach((value, key) => {
    response.headers.set(key, value);
  });
  return response;
}

function corsHeaders(request: NextRequest): Headers {
  const h = new Headers();
  const origin = request.headers.get("origin");
  h.set("Access-Control-Allow-Origin", origin || "*");
  h.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  h.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Authorization, X-Requested-With"
  );
  h.set("Access-Control-Max-Age", "86400");
  h.set("Vary", "Origin");
  if (isDiscoveryPath(request.nextUrl.pathname)) {
    h.set("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
  }
  return h;
}

export const config = {
  matcher: [
    /*
     * Run on all paths except static assets / Next internals.
     * Needed so www→apex applies sitewide.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)",
  ],
};
