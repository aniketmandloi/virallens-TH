import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const password = "correct horse";

test("a user with a document and a chat deletes their account and cannot sign in again", async ({
  page,
}) => {
  const email = `${randomUUID()}@example.com`;
  const emailField = page.getByLabel("Email");
  const passwordField = page.getByLabel("Password");

  await page.goto("/sign-up");
  await emailField.fill(email);
  await passwordField.fill(password);
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "Documents" }).click();
  await page.getByLabel("Document file").setInputFiles({
    name: "handbook.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Annual leave\n\nEmployees get 25 days a year.\n"),
  });
  const row = page.getByRole("row", { name: "handbook.md" });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });
  await row.getByRole("link").click();
  const fileUrl = await page
    .getByRole("link", { name: "Open file" })
    .getAttribute("href");

  await page.getByRole("link", { name: "Chat", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Question" })
    .fill("How many days of annual leave do employees get?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("button", { name: "Source 1" })).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete account" }).click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Delete account" });
  await passwordField.fill("wrong horse");
  await confirm.click();
  await expect(dialog.getByText("Wrong password.")).toBeVisible();

  await passwordField.fill(password);
  await confirm.click();
  await expect(page).toHaveURL("/sign-in");
  expect((await page.request.get(fileUrl ?? "")).status()).toBe(401);

  await emailField.fill(email);
  await passwordField.fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
});
