import seekertracker from "./eslint-rules/seekertracker.mjs";
import tsParser from "@typescript-eslint/parser";

/** Fast lint of the gardening rules only. Full `npm run lint` still reports pre-existing Next/React errors. */
export default [
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: "latest", sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    plugins: { seekertracker },
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "off",
    },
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
      "eslint-rules/**",
    ],
  },
];
