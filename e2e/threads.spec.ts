import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a user gets a cited answer about a file, and a refusal for an unrelated question", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Upload a document first.")).toBeVisible();

  await page.getByRole("link", { name: "Upload a document" }).click();
  await page.getByLabel("Document file").setInputFiles({
    name: "handbook.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      "# Annual leave\n\nEmployees get 25 days of leave a year.\n",
    ),
  });
  await expect(
    page.getByRole("row", { name: "handbook.md" }).getByText("Ready"),
  ).toBeVisible({ timeout: 30_000 });

  await page.getByRole("link", { name: "Chat", exact: true }).click();
  // Holds the answer back until the page has shown that it is working.
  const searchingShown = Promise.withResolvers<void>();
  await page.route("**/api/threads", async (route) => {
    await searchingShown.promise;
    await route.continue();
  });
  const question = page.getByRole("textbox", { name: "Question" });
  await question.fill("How many days of annual leave do employees get?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Searching your documents…")).toBeVisible();
  searchingShown.resolve();

  await expect(page).toHaveURL(/\/threads\/[\da-f-]{36}$/);
  const card = page.getByRole("button", { name: "handbook.md" });
  await expect(card).toContainText("Version 1");
  await page.getByRole("button", { name: "Source 1" }).click();
  await expect(card).toBeFocused();
  await card.click();
  const passage = page.getByRole("dialog", { name: "handbook.md" });
  await expect(passage).toContainText("Employees get 25 days of leave a year.");
  await passage.getByRole("button", { name: "Close" }).click();
  await expect(passage).toBeHidden();

  await question.fill("Which volcano erupted?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(
    page.getByText("I couldn't find this in your documents"),
  ).toBeVisible();
  await expect(
    page.getByText("Closest passages we checked. These are not an answer."),
  ).toBeVisible();
});
