import { expect, test } from "@playwright/test";

test("the web origin serves the api's current commit", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toStrictEqual({ commit: process.env.COMMIT_SHA });
});
