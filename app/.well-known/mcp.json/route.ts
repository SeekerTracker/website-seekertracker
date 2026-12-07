import { mcpInfo, MCP_CORS_HEADERS } from "app/(utils)/lib/mcpServer";

export const runtime = "nodejs";
export const dynamic = "force-static";

/** GET /.well-known/mcp.json — MCP server discovery card */
export async function GET() {
  return new Response(JSON.stringify(mcpInfo(), null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      ...MCP_CORS_HEADERS,
    },
  });
}
export async function OPTIONS() {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}
