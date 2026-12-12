import { defineConfig, devices } from "@playwright/test";

const { API_ORIGIN, WEB_ORIGIN, LLM_BASE_URL, CI } = process.env;
const isLocal = WEB_ORIGIN?.startsWith("http://localhost:");
const usesModelStub = LLM_BASE_URL?.startsWith("http://localhost:");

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
        {
          command: "pnpm --filter api start",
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
