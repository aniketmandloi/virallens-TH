import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "Documents", exact: true }).click();
});

test("a user reads a document's overview and asks a suggested question", async ({
  page,
}) => {
  await page.getByLabel("Document file").setInputFiles({
    name: "handbook.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      "# Annual leave\n\nEmployees get 25 days of leave a year.\n\n# Salaries\n\nSalaries arrive on the last Friday.\n",
    ),
  });
  const row = page.getByRole("row", { name: "handbook.md" });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });
  await row.getByRole("link", { name: "handbook.md" }).click();

  await expect(page).toHaveURL(/\/documents\/[\da-f-]{36}$/);
  await expect(
    page.getByRole("heading", { name: "handbook.md" }),
  ).toBeVisible();
  const cards = page.getByRole("button", { name: "handbook.md" });
  await expect(cards).toHaveCount(2, { timeout: 30_000 });
  await page.getByRole("button", { name: "Source 2" }).click();
  await expect(cards.nth(1)).toBeFocused();
  await expect(cards.nth(1)).toContainText("last Friday");

  const suggestions = page.getByRole("button", { name: /^Part \d/ });
  await expect(suggestions).toHaveCount(3);
  const question = (await suggestions.first().textContent()) ?? "";
  await suggestions.first().click();
  await expect(page).toHaveURL(/\/threads\/[\da-f-]{36}$/);
  await expect(page.getByText("Searching only")).toBeVisible();
  await expect(page.getByText(question).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Source 1" })).toBeVisible();
});

test("a partly scanned PDF overview links to a searchable page", async ({
  page,
}) => {
  await page
    .getByLabel("Document file")
    .setInputFiles("apps/api/test/fixtures/partly-scanned.pdf");
  const row = page.getByRole("row", { name: "partly-scanned.pdf" });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });
  await row.getByRole("link", { name: "partly-scanned.pdf" }).click();

  await expect(
    page.getByText("Pages 2 and 4 have no text and can't be searched"),
  ).toBeVisible();
  const card = page.getByRole("link", { name: "partly-scanned.pdf" });
  await expect(card).toHaveAttribute(
    "href",
    /\/versions\/[\da-f-]{36}\/file#page=1$/,
    {
      timeout: 30_000,
    },
  );
});
