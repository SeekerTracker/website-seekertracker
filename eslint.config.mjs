import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function read(rel) {
  return fs.readFileSync(path.join(__dirname, rel), "utf8");
}

function mcpToolNames() {
  const src = read("app/(utils)/lib/mcpDiscovery.ts");
  const block = src.split("export const MCP_TOOL_NAMES = [")[1]?.split("] as const")[0] ?? "";
  return [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

let skillCorpus;
function agentSkillCorpus() {
  if (skillCorpus !== undefined) return skillCorpus;
  const dir = path.join(__dirname, "skills/seekertracker");
  let out = "";
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".md") || entry.name.endsWith(".txt")) {
        out += `\n${fs.readFileSync(full, "utf8")}`;
      }
    }
  };
  walk(dir);
  skillCorpus = out;
  return skillCorpus;
}

function mentionsPath(corpus, endpointPath) {
  const escaped = endpointPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}(?![A-Za-z0-9_./-])`).test(corpus);
}

const seekertracker = {
  rules: {
    "public-endpoint-in-skill": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Every PUBLIC_ENDPOINTS path must appear in the installed agent skill.",
        },
        schema: [],
        messages: {
          missing:
            'Public endpoint "{{path}}" is missing from skills/seekertracker. Add it to skills/seekertracker/references/api.md (and the intent table in SKILL.md when agents should call it). /llms.txt and /api are generated from PUBLIC_ENDPOINTS; the installed skill is not.',
        },
      },
      create(context) {
        const file = context.filename.replaceAll("\\", "/");
        if (!file.endsWith("/app/(utils)/lib/publicApi.ts")) return {};
        const corpus = agentSkillCorpus();
        return {
          Property(node) {
            if (node.key.type !== "Identifier" || node.key.name !== "path") return;
            if (node.value.type !== "Literal" || typeof node.value.value !== "string") return;
            const endpointPath = node.value.value;
            if (mentionsPath(corpus, endpointPath)) return;
            context.report({ node: node.value, messageId: "missing", data: { path: endpointPath } });
          },
        };
      },
    },
    "no-hardcoded-mcp-tool-name": {
      meta: {
        type: "problem",
        docs: {
          description:
            "MCP tool names are listed once in MCP_TOOL_NAMES and generated into /llms.txt.",
        },
        schema: [],
        messages: {
          hardcoded:
            'Do not hard-code MCP tool "{{name}}" here. Add it to MCP_TOOL_NAMES in app/(utils)/lib/mcpDiscovery.ts and a handler in mcpServer.ts. /llms.txt gets the name from mcpDiscovery().',
          unreadable:
            "Could not read MCP_TOOL_NAMES from app/(utils)/lib/mcpDiscovery.ts. Keep that array as double-quoted strings so this lint can reject a second copy.",
        },
      },
      create(context) {
        const file = context.filename.replaceAll("\\", "/");
        if (
          file.endsWith("/app/(utils)/lib/mcpDiscovery.ts") ||
          file.endsWith("/app/(utils)/lib/mcpServer.ts")
        ) {
          return {};
        }
        const names = mcpToolNames();
        if (names.length === 0) {
          return {
            Program(node) {
              context.report({ node, messageId: "unreadable" });
            },
          };
        }
        const nameSet = new Set(names);
        return {
          Literal(node) {
            if (typeof node.value !== "string" || !nameSet.has(node.value)) return;
            context.report({ node, messageId: "hardcoded", data: { name: node.value } });
          },
        };
      },
    },
    "no-mcp-discovery-cast": {
      meta: {
        type: "problem",
        docs: {
          description: "McpDiscovery is only constructed by mcpDiscovery().",
        },
        schema: [],
        messages: {
          cast: "Do not cast to McpDiscovery. Call mcpDiscovery() from app/(utils)/lib/mcpDiscovery.ts so the tool list is MCP_TOOL_NAMES.",
        },
      },
      create(context) {
        const file = context.filename.replaceAll("\\", "/");
        if (file.endsWith("/app/(utils)/lib/mcpDiscovery.ts")) return {};
        return {
          TSAsExpression(node) {
            const typeNode = node.typeAnnotation;
            if (typeNode?.type !== "TSTypeReference") return;
            const typeName = typeNode.typeName;
            if (typeName?.type !== "Identifier" || typeName.name !== "McpDiscovery") return;
            context.report({ node, messageId: "cast" });
          },
        };
      },
    },
  },
};

// eslint-config-next 16 ships flat configs. FlatCompat cannot load them
// (it crashes while formatting the config error). Import the flat configs directly.
const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    plugins: { seekertracker },
    rules: {
      "seekertracker/public-endpoint-in-skill": "error",
      "seekertracker/no-hardcoded-mcp-tool-name": "error",
      "seekertracker/no-mcp-discovery-cast": "error",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
