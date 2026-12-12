import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

function makeHandbook(days: number) {
  return {
    name: "handbook.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      `# Annual leave\n\nEmployees get ${days} days of leave a year.\n`,
    ),
  };
}

test("a user uploads version 2, and the next answer cites it", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  const documentsLink = page.getByRole("link", {
    name: "Documents",
    exact: true,
  });
  const fileInput = page.getByLabel("Document file");
  const row = page.getByRole("row", { name: "handbook.md" });
  await documentsLink.click();
  await fileInput.setInputFiles(makeHandbook(20));
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("link", { name: "Chat", exact: true }).click();
  const question = page.getByRole("textbox", { name: "Question" });
  const askButton = page.getByRole("button", { name: "Ask", exact: true });
  const cards = page.getByRole("button", { name: "handbook.md" });
  await question.fill("How many days of annual leave do employees get?");
  await askButton.click();
  await expect(page).toHaveURL(/\/threads\/[\da-f-]{36}$/);
  await expect(cards).toContainText("Employees get 20 days");
  const threadUrl = page.url();

  await documentsLink.click();
  await expect(row).toBeVisible();
  await fileInput.setInputFiles(makeHandbook(25));
  const dialog = page.getByRole("alertdialog", {
    name: "Is this a new version of handbook.md?",
  });
  await dialog.getByRole("button", { name: "New version" }).click();
  await expect(row.getByText("Version 2 · updated")).toBeVisible({
    timeout: 30_000,
  });

  await page.goto(threadUrl);
  await expect(cards).toContainText(
    "From version 1, since replaced by version 2. Ask again for a current answer.",
  );
  await question.fill("How many days of annual leave do employees get?");
  await askButton.click();
  await expect(cards).toHaveCount(2);
  await expect(cards.last()).toContainText("Version 2");
  await expect(cards.last()).toContainText("Employees get 25 days");
});
