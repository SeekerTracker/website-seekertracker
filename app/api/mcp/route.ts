import {
  handleMcpGet,
  handleMcpOptions,
  handleMcpPost,
  handleMcpUnsupported,
} from "app/(utils)/lib/mcpServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public read-only MCP server (Streamable HTTP, stateless).
 * Served at https://seekertracker.com/mcp (rewritten to /api/mcp).
 */
export async function POST(request: Request) {
  return handleMcpPost(request);
}

export async function GET(request: Request) {
  return handleMcpGet(request);
}

export async function OPTIONS() {
  return handleMcpOptions();
}

export async function DELETE() {
  return handleMcpUnsupported();
}
