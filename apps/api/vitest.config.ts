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
      MODEL_ANSWER: "answer-model",
      MODEL_REWRITE: "rewrite-model",
      // Better Auth skips its origin check when either of these says "test".
      NODE_ENV: "production",
      RETRIEVAL_MIN_SCORE: "0.3",
      TEST: "",
      WEB_ORIGIN: "http://web.test",
    },
    globalSetup: "test/database.ts",
    setupFiles: "test/no-overviews.ts",
    restoreMocks: true,
  },
});
