import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { APP_ENV: "test", COMMIT_SHA: "test-commit" },
    globalSetup: "test/database.ts",
    restoreMocks: true,
  },
});
