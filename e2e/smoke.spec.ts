import { expect, test } from "@playwright/test";

test("the web origin serves the home page and the api's current commit", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Chat with your documents" }),
  ).toBeVisible();

  const health = await page.request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toStrictEqual({ commit: process.env.COMMIT_SHA });
});
