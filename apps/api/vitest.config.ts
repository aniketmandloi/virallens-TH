import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      APP_ENV: "test",
      BETTER_AUTH_SECRET: "only-for-tests-0123456789-abcdefghij",
      BETTER_AUTH_URL: "http://api.test",
      BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_test_secret",
      COMMIT_SHA: "test-commit",
      LLM_API_KEY: "only-for-tests",
      LLM_BASE_URL: "http://models.test",
      // Better Auth skips its origin check when either of these says "test".
      NODE_ENV: "production",
      TEST: "",
      WEB_ORIGIN: "http://web.test",
    },
    globalSetup: "test/database.ts",
    restoreMocks: true,
  },
});
