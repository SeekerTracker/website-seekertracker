import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Next's preset only warns. Agents need a failure that says what to write instead.
      "@typescript-eslint/no-explicit-any": "off",
      // Existing client pages trip the React compiler rules. They stay visible
      // as warnings until a pass rewrites those effects. `any` is still an error.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSAnyKeyword",
          message:
            "Do not use `any`. Name the value. Catalog JSON uses CatalogPayload in AppsClient. The DOWNLOADS R2 binding uses getDownloadsBucket() in app/(utils)/lib/downloadsBucket.ts.",
        },
      ],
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
