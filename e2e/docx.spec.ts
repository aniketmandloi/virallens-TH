import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a user asks about a DOCX file and reads the cited passage in a panel", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "Documents" }).click();
  await page
    .getByLabel("Document file")
    .setInputFiles("apps/api/test/fixtures/handbook.docx");
  await expect(
    page.getByRole("row", { name: "handbook.docx" }).getByText("Ready"),
  ).toBeVisible({ timeout: 30_000 });

  await page.getByRole("link", { name: "Chat", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Question" })
    .fill("How many days per year is the annual leave entitlement?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page).toHaveURL(/\/threads\/[\da-f-]{36}$/);
  await page
    .getByRole("button", { name: "handbook.docx" })
    .filter({ hasText: "Version 1" })
    .click();
  const passage = page.getByRole("dialog", { name: "handbook.docx" });
  await expect(passage.getByText("Entitlement", { exact: true })).toBeVisible();
  await expect(passage).toContainText("Annual leave | 25");
});
