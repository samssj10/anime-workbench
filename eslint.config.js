import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import globals from "globals";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/.wrangler/**", "**/playwright-report/**", "**/test-results/**"],
  },

  // Plain JS/MJS (config files, Node scripts): no type information available.
  {
    files: ["**/*.{js,mjs}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  // TypeScript everywhere: strict, type-aware rules. Each package's tsconfig drives the project service.
  {
    files: ["**/*.{ts,tsx}"],
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "ExportDefaultDeclaration",
          message: "Use named exports only.",
        },
        {
          selector: "ExportSpecifier[exported.name='default']",
          message: "Use named exports only.",
        },
      ],
    },
  },

  // Determinism (CLAUDE.md rule 8): rig and animation code takes an injected Clock/Rng.
  // src/lib (the real clock) and the HUD/perf harness are intentionally outside this scope.
  {
    files: [
      "packages/rig-core/src/**/*.ts",
      "packages/player/src/**/*.ts",
      "apps/web/src/render/**/*.ts",
      "apps/web/src/rig/**/*.ts",
    ],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Inject a seeded Rng from src/lib." },
        { object: "Date", property: "now", message: "Inject a Clock from src/lib." },
        { object: "performance", property: "now", message: "Inject a Clock from src/lib." },
      ],
    },
  },

  // React app: hooks rules and accessibility rules.
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    languageOptions: { globals: globals.browser },
  },

  // Tests may use non-null assertions; config files must default-export.
  {
    files: ["**/*.test.{ts,tsx}", "**/e2e/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    files: ["**/*.config.{ts,js,mjs}", "apps/gateway/src/index.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
);
