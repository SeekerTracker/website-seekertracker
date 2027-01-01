import { NextRequest, NextResponse } from "next/server";
import { reverifyRemovedDapps } from "app/(utils)/lib/dappStore";
import { hasTurso } from "app/(utils)/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * One-off / admin: re-check packages currently marked removed against the
 * official Solana dApp Store. Restores any that a direct lookup still finds.
 * Does not mark new removals.
 *
 * Auth: Authorization: Bearer $CRON_SECRET (or ?secret=)
 * GET|POST /api/cron/reverify-removed-dapps
 */
function auth(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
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
    const stats = await reverifyRemovedDapps();
    return NextResponse.json({ ok: true, ...stats });
  } catch (e) {
    console.error("reverify-removed-dapps", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}

export const POST = GET;
