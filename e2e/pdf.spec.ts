import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a user asks about a PDF and opens its source at the cited page", async ({
  page,
  context,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "Documents" }).click();
  await page
    .getByLabel("Document file")
    .setInputFiles("apps/api/test/fixtures/irs-tables.pdf");
  const row = page.getByRole("row", { name: "irs-tables.pdf" });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });
  await expect(row.getByText("2 pages")).toBeVisible();

  await page.getByRole("link", { name: "Chat", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Question" })
    .fill(
      "Which table shows all returns by size of adjusted gross income and by filing status?",
    );
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const card = page.getByRole("link", { name: "irs-tables.pdf" });
  await expect(card).toContainText("Page 2 (printed as 50)");

  // Headless Chromium downloads PDFs instead of showing them, so the tab gets the file as text.
  let contentType: string | undefined;
  await context.route("**/file*", async (route) => {
    const response = await route.fetch();
    contentType = response.headers()["content-type"];
    await route.fulfill({ response, contentType: "text/plain" });
  });
  const opened = context.waitForEvent("page");
  await card.click();
  await expect(await opened).toHaveURL(
    /\/versions\/[\da-f-]{36}\/file#page=2$/,
  );
  expect(contentType).toBe("application/pdf");
});
