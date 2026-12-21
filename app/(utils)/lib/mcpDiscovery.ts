/**
 * Canonical MCP tool names. The discovery sentence in /llms.txt is generated
 * from this array (see mcpDiscovery()). Handlers live in mcpServer.ts and
 * must cover every name: defineTools() fails typecheck otherwise.
 *
 * Add a name here first, then add the handler. Do not paste these names into
 * publicApi.ts, llms.txt, or the skill by hand.
 */
import { SITE_ORIGIN } from "./publicApi";

declare const mcpDiscoveryBrand: unique symbol;

/** Only mcpDiscovery() can construct this. Do not cast to it. */
export type McpDiscovery = {
  readonly [mcpDiscoveryBrand]: true;
  readonly toolsLine: string;
};

export const MCP_TOOL_NAMES = [
  "search_dapps",
  "list_new_dapps",
  "get_dapp",
  "list_dapp_categories",
  "list_dapp_developers",
  "lookup_seekerid",
  "lookup_wallet_seekerids",
  "search_seekerids",
  "get_seekerid_activations",
  "get_daily_active_users",
  "get_prices",
  "get_skr_stats",
  "get_skr_burns",
  "get_sweep_winners",
  "get_snake_leaderboard",
  "get_seeker_fund",
  "get_site_health",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

function seal(toolsLine: string): McpDiscovery {
  return { toolsLine } as McpDiscovery;
}

export function mcpDiscovery(): McpDiscovery {
  const toolsLine = `Add ${SITE_ORIGIN}/mcp as a remote (Streamable HTTP) MCP server. Tools: ${MCP_TOOL_NAMES.join(", ")}.`;
  return seal(toolsLine);
}
