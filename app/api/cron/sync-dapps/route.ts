import { NextRequest, NextResponse } from "next/server";
import {
  ensureDappSchema,
  syncDappsFromCategories,
  type UpstreamCategory,
} from "app/(utils)/lib/dappStore";
import { fetchAllDapps } from "app/(utils)/lib/dappStoreCatalog";
import { getTurso, hasTurso } from "app/(utils)/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const FETCH_BUDGET_MS = 90_000;

function auth(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const h = req.headers.get("authorization") || "";
  return h === `Bearer ${secret}` || req.nextUrl.searchParams.get("secret") === secret;
}

export async function GET(req: NextRequest) {
  if (!auth(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasTurso()) {
    return NextResponse.json({ error: "Turso not configured" }, { status: 503 });
  }

  try {
    const { categories, pagesOk, lastError, complete } = await fetchAllDapps(
      Date.now() + FETCH_BUDGET_MS
    );
    if (!categories.length) {
      return NextResponse.json(
        {
          ok: false,
          error: "empty catalog",
          detail: lastError,
          pagesOk,
          complete,
        },
        { status: 502 }
      );
    }

    const db = getTurso();
    await ensureDappSchema(db);
    const stats = await syncDappsFromCategories(
      categories as UpstreamCategory[],
      db,
      { complete }
    );

    return NextResponse.json({
      ok: true,
      categories: categories.length,
      pagesOk,
      detail: complete ? null : lastError,
      ...stats,
    });
  } catch (e) {
    console.error("sync-dapps", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}

export const POST = GET;
