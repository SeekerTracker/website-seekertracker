/**
 * Local ESLint rules that keep agent-copied dApp Store logic from drifting.
 * Each message names the file to edit.
 */

const FORMAT_BYTES = "app/(utils)/lib/formatBytes.ts";
const QUERY = "app/(utils)/lib/dappStoreQuery.ts";
const RULES_DIR = "eslint-rules/";

function filename(context) {
  return context.filename.replaceAll("\\", "/");
}

function inFile(context, suffix) {
  return filename(context).endsWith(suffix);
}

function isInstallPurposeLiteral(node) {
  return node?.type === "Literal" && node.value === "install";
}

function purposeComparedToInstall(node) {
  if (node.type !== "BinaryExpression") return false;
  if (node.operator !== "===" && node.operator !== "==") return false;
  const left = node.left;
  const right = node.right;
  const leftPurpose =
    left.type === "MemberExpression" &&
    !left.computed &&
    left.property.type === "Identifier" &&
    left.property.name === "purpose";
  const rightPurpose =
    right.type === "MemberExpression" &&
    !right.computed &&
    right.property.type === "Identifier" &&
    right.property.name === "purpose";
  return (leftPurpose && isInstallPurposeLiteral(right)) ||
    (rightPurpose && isInstallPurposeLiteral(left));
}

const oneApkSizeHelper = {
  meta: {
    type: "problem",
    docs: {
      description:
        "APK size extraction lives only in formatBytes.ts as releaseApkSize()",
    },
    schema: [],
    messages: {
      bannedName:
        "Do not define {{name}}. Import releaseApkSize from app/(utils)/lib/formatBytes.ts.",
      installPurpose:
        'Do not compare files[].purpose to "install" here. Import releaseApkSize from app/(utils)/lib/formatBytes.ts (it owns DAPP_INSTALL_FILE_PURPOSE).',
    },
  },
  create(context) {
    if (inFile(context, FORMAT_BYTES)) return {};
    const banned = new Set([
      "apkSizeFromRelease",
      "upstreamApkSize",
      "releaseApkSize",
    ]);
    function checkName(node, name) {
      if (banned.has(name)) {
        context.report({ node, messageId: "bannedName", data: { name } });
      }
    }
    return {
      FunctionDeclaration(node) {
        if (node.id?.name) checkName(node.id, node.id.name);
      },
      VariableDeclarator(node) {
        if (node.id.type === "Identifier") checkName(node.id, node.id.name);
      },
      BinaryExpression(node) {
        if (purposeComparedToInstall(node)) {
          context.report({ node, messageId: "installPurpose" });
        }
      },
    };
  },
};

const oneDappCatalogFields = {
  meta: {
    type: "problem",
    docs: {
      description:
        "dApp Store GraphQL field lists live only in dappStoreQuery.ts",
    },
    schema: [],
    messages: {
      appFields:
        "Do not declare APP_FIELDS here. Import DAPP_CATALOG_APP_FIELDS from app/(utils)/lib/dappStoreQuery.ts.",
      installFile:
        "Do not paste installFile/files GraphQL selections here. Import DAPP_APK_SIZE_FIELDS (or DAPP_CATALOG_APP_FIELDS / DAPP_DETAIL_RELEASE_FIELDS) from app/(utils)/lib/dappStoreQuery.ts.",
      graphqlUrl:
        "Do not hardcode the Solana dApp Store GraphQL URL. Import DAPPSTORE_GRAPHQL_URL from app/(utils)/lib/dappStoreQuery.ts.",
    },
  },
  create(context) {
    if (inFile(context, QUERY) || filename(context).includes(RULES_DIR)) return {};
    function checkText(node, text) {
      if (typeof text !== "string") return;
      if (text.includes("installFile {") || text.includes("installFile{")) {
        context.report({ node, messageId: "installFile" });
      }
      if (text.includes("dappstore.solanamobile.com/graphql")) {
        context.report({ node, messageId: "graphqlUrl" });
      }
    }
    return {
      VariableDeclarator(node) {
        if (node.id.type === "Identifier" && node.id.name === "APP_FIELDS") {
          context.report({ node, messageId: "appFields" });
        }
      },
      Literal(node) {
        checkText(node, node.value);
      },
      TemplateElement(node) {
        checkText(node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};

const plugin = {
  meta: { name: "seekertracker", version: "1.0.0" },
  rules: {
    "one-apk-size-helper": oneApkSizeHelper,
    "one-dapp-catalog-fields": oneDappCatalogFields,
  },
};

export default plugin;
