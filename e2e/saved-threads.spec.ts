import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a user asks a follow-up, reopens the chat after a reload and deletes it", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("No chats yet.")).toBeVisible();

  await page.goto("/documents");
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

  await page.goto("/");
  const firstQuestion = "What annual leave do employees get?";
  const question = page.getByRole("textbox", { name: "Question" });
  const ask = page.getByRole("button", { name: "Ask", exact: true });
  const sources = page.getByRole("button", { name: "Source 1" });
  await question.fill(firstQuestion);
  await ask.click();
  await expect(page).toHaveURL(/\/threads\//);
  await expect(sources).toHaveCount(1);
  const chats = page.getByRole("navigation", { name: "Chats" });
  const savedChat = chats.getByRole("link", { name: firstQuestion });
  await expect(savedChat).toHaveAttribute("aria-current", "page");

  // On its own this shares no words with the document, so it would be refused.
  const followUp = "And is that all?";
  await question.fill(followUp);
  await ask.click();
  await expect(sources).toHaveCount(2);

  await chats.getByRole("link", { name: "New chat" }).click();
  await expect(page).toHaveURL("/");
  await page.reload();
  await savedChat.click();
  await expect(
    page.getByRole("main").getByText(followUp, { exact: true }),
  ).toBeVisible();
  await expect(sources).toHaveCount(2);

  await chats.getByRole("button", { name: "Delete chat" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("No chats yet.")).toBeVisible();
});
