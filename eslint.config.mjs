import comments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import eslint from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/.next/",
    "**/.vercel/",
    "**/next-env.d.ts",
    "playwright-report/",
    "test-results/",
  ]),
  eslint.configs.recommended,
  tseslint.configs.recommended,
  comments.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "no-console": "error",
      "@eslint-community/eslint-comments/require-description": "error",
    },
  },
);
