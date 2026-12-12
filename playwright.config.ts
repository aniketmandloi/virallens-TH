import { defineConfig, devices } from "@playwright/test";

const {
  API_ORIGIN,
  WEB_ORIGIN,
  LLM_BASE_URL,
  NEXT_PUBLIC_VERCEL_BLOB_API_URL,
  CI,
} = process.env;
const isLocal = WEB_ORIGIN?.startsWith("http://localhost:");
const usesModelStub = LLM_BASE_URL?.startsWith("http://localhost:");
const usesBlobStub =
  NEXT_PUBLIC_VERCEL_BLOB_API_URL?.startsWith("http://localhost:");

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(CI),
  use: { baseURL: WEB_ORIGIN, ...devices["Desktop Chrome"] },
  webServer: isLocal
    ? [
        ...(usesModelStub
          ? [
              {
                command: "node e2e/model-stub.ts",
                port: Number(new URL(LLM_BASE_URL ?? "").port),
                reuseExistingServer: !CI,
              },
            ]
          : []),
        ...(usesBlobStub
          ? [
              {
                command: "node e2e/blob-stub.ts",
                port: Number(
                  new URL(NEXT_PUBLIC_VERCEL_BLOB_API_URL ?? "").port,
                ),
                reuseExistingServer: !CI,
              },
            ]
          : []),
        {
          command: usesBlobStub
            ? "node --env-file-if-exists=.env --import ./e2e/blob-fetch.ts apps/api/src/listen.ts"
            : "pnpm --filter api start",
          url: `${API_ORIGIN}/api/health`,
          reuseExistingServer: !CI,
        },
        {
          command: "pnpm --filter web start",
          url: WEB_ORIGIN,
          reuseExistingServer: !CI,
        },
      ]
    : undefined,
});
