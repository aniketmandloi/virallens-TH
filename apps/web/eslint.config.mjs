import nextVitals from "eslint-config-next/core-web-vitals";
import { defineConfig } from "eslint/config";
import baseConfig from "../../eslint.config.mjs";

export default defineConfig(nextVitals, baseConfig, {
  settings: { next: { rootDir: import.meta.dirname } },
});
