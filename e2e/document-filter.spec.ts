import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a chat limited to one of two documents cites only that one", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/documents");
  for (const [name, contents] of [
    ["handbook.md", "Employees get annual leave of 25 days."],
    ["contract.md", "Employees get annual leave of 20 days."],
  ]) {
    await page.getByLabel("Document file").setInputFiles({
      name,
      mimeType: "text/markdown",
      buffer: Buffer.from(contents),
    });
    await expect(
      page.getByRole("row", { name }).getByText("Ready"),
    ).toBeVisible({ timeout: 30_000 });
  }

  await page.goto("/");
  const chip = page.getByRole("button", { name: "contract.md" });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("textbox", { name: "Question" })
    .fill("What annual leave do employees get?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  await expect(page).toHaveURL(/\/threads\//);
  await expect(page.getByText("Searching only")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sources" })).toBeVisible();
  const cards = page.getByRole("button", { name: /\.md/ });
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("contract.md");
  await expect(cards).toContainText("20 days");
});
