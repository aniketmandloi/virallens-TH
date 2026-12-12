import { defineConfig, devices } from "@playwright/test";

const { API_ORIGIN, WEB_ORIGIN, CI } = process.env;
const isLocal = WEB_ORIGIN?.startsWith("http://localhost:");

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(CI),
  use: { baseURL: WEB_ORIGIN, ...devices["Desktop Chrome"] },
  webServer: isLocal
    ? [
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
