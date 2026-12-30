import { createRequire } from "module";
import seekertracker from "./eslint-rules/seekertracker.mjs";

const require = createRequire(import.meta.url);
const nextCoreWebVitals = require("eslint-config-next/core-web-vitals");
const nextTypescript = require("eslint-config-next/typescript");

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    plugins: { seekertracker },
    rules: {
      "seekertracker/one-apk-size-helper": "error",
      "seekertracker/one-dapp-catalog-fields": "error",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      ".open-next/**",
    ],
  },
];

export default eslintConfig;
