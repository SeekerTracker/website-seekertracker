import type { Metadata } from "next";
import Backbutton from "app/(components)/shared/Backbutton";
import { SITE_ORIGIN } from "app/(utils)/lib/publicApi";
import { MCP_TOOL_LIST } from "app/(utils)/lib/mcpServer";
import styles from "../developers/page.module.css";

const TITLE = "Seeker Tracker MCP server";
const DESCRIPTION =
  "Public read-only MCP server for Seeker dApps, .skr SeekerIDs, daily active users, SKR stats and prices. Streamable HTTP, no auth.";
const MCP_URL = `${SITE_ORIGIN}/mcp`;
const URL = `${SITE_ORIGIN}/mcp-docs`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: URL,
    siteName: "SeekerTracker",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
    site: "@Seeker_Tracker",
  },
};

const SNIPPETS: { label: string; code: string }[] = [
  {
    label: "Claude Code",
    code: `claude mcp add --transport http seekertracker ${MCP_URL}`,
  },
  {
    label: "Claude.ai / Claude Desktop (custom connector)",
    code: `Settings → Connectors → Add custom connector
Name: Seeker Tracker
URL:  ${MCP_URL}`,
  },
  {
    label: "Claude Desktop (claude_desktop_config.json, via mcp-remote)",
    code: `{
  "mcpServers": {
    "seekertracker": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "${MCP_URL}"]
    }
  }
}`,
  },
  {
    label: "Cursor (.cursor/mcp.json)",
    code: `{
  "mcpServers": {
    "seekertracker": {
      "url": "${MCP_URL}"
    }
  }
}`,
  },
  {
    label: "VS Code (.vscode/mcp.json)",
    code: `{
  "servers": {
    "seekertracker": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`,
  },
  {
    label: "Codex (~/.codex/config.toml)",
    code: `[mcp_servers.seekertracker]
url = "${MCP_URL}"`,
  },
  {
    label: "Test with MCP Inspector",
    code: `npx @modelcontextprotocol/inspector --cli ${MCP_URL} --transport http --method tools/list`,
  },
  {
    label: "Raw JSON-RPC with curl",
    code: `curl -sS ${MCP_URL} \\
  -H 'Content-Type: application/json' \\
  -H 'Accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_daily_active_users","arguments":{"historyDays":3}}}'`,
  },
];

export default function McpDocsPage() {
  return (
    <div className={styles.main}>
      <Backbutton />
      <header className={styles.header}>
        <p className={styles.eyebrow}>MCP</p>
        <h1 className={styles.title}>Seeker Tracker MCP server</h1>
        <p className={styles.lead}>
          Let AI assistants query live Seeker data directly: dApp Store catalog,
          SeekerIDs, daily active users, SKR stats and prices. Read-only, no API key.
        </p>
        <div className={styles.links}>
          <a href="/.well-known/mcp.json" className={styles.secondary}>
            Server card
          </a>
          <a href="/developers" className={styles.secondary}>
            REST API docs
          </a>
          <a href="/llms.txt" className={styles.secondary}>
            llms.txt
          </a>
        </div>
      </header>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>Server URL</h2>
        <pre className={styles.code}>{MCP_URL}</pre>
        <ul className={styles.list} style={{ marginTop: "0.9rem" }}>
          <li>
            <strong>Transport:</strong> Streamable HTTP (stateless, JSON-RPC over POST)
          </li>
          <li>
            <strong>Auth:</strong> none. <strong>CORS:</strong> open.
          </li>
          <li>
            <strong>Access:</strong> read-only. No tool writes, signs or spends anything.
          </li>
          <li>
            <strong>Limits:</strong> list tools are paginated (<code>limit</code>/<code>offset</code>);
            please cache and be polite.
          </li>
        </ul>
      </section>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>Connect your client</h2>
        {SNIPPETS.map((s) => (
          <div key={s.label}>
            <p className={styles.cardLabel}>{s.label}</p>
            <pre className={styles.code}>{s.code}</pre>
          </div>
        ))}
      </section>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>Tools ({MCP_TOOL_LIST.length})</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Tool</th>
                <th>What it does</th>
              </tr>
            </thead>
            <tbody>
              {MCP_TOOL_LIST.map((t) => (
                <tr key={t.name}>
                  <td>
                    <code>{t.name}</code>
                  </td>
                  <td>{t.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
