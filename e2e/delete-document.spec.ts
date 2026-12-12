import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a user deletes a cited document, which removes the answer and refuses the next one", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await page.getByLabel("Document file").setInputFiles({
    name: "handbook.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      "# Annual leave\n\nEmployees get 25 days of leave a year.\n",
    ),
  });
  const row = page.getByRole("row", { name: "handbook.md" });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });
  await row.getByRole("link").click();
  const fileUrl = await page
    .getByRole("link", { name: "Open file" })
    .getAttribute("href");

  await page.getByRole("link", { name: "Chat", exact: true }).click();
  const question = page.getByRole("textbox", { name: "Question" });
  const askButton = page.getByRole("button", { name: "Ask", exact: true });
  await question.fill("How many days of annual leave do employees get?");
  await askButton.click();
  await expect(page).toHaveURL(/\/threads\/[\da-f-]{36}$/);
  await expect(page.getByRole("button", { name: "Source 1" })).toBeVisible();
  const threadUrl = page.url();

  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await row.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(
    dialog.getByText(
      "This removes the document, all its versions, and 1 answer that cites it.",
    ),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Delete document" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  expect((await page.request.get(fileUrl ?? "")).status()).toBe(404);

  await page.goto(threadUrl);
  await expect(
    page.getByText("This answer was removed because its source was deleted."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Source 1" })).toBeHidden();

  await question.fill("How many days of annual leave do employees get?");
  await askButton.click();
  await expect(
    page.getByText("I couldn't find this in your documents"),
  ).toBeVisible();
});
