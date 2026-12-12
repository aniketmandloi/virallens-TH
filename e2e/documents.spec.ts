import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a user uploads a Markdown file, sees it become ready and opens it", async ({
  page,
}) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();

  const fileInput = page.getByLabel("Document file");
  await fileInput.setInputFiles({
    name: "setup.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("MZ"),
  });
  await expect(
    page.getByText("Only PDF, DOCX, TXT and Markdown files are supported."),
  ).toBeVisible();

  // Holds processing back until the page has shown it.
  const processingShown = Promise.withResolvers<void>();
  await page.route("**/process", async (route) => {
    await processingShown.promise;
    await route.continue();
  });
  const contents = "# Annual leave\n\nEmployees get 25 days of leave a year.\n";
  await fileInput.setInputFiles({
    name: "handbook.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(contents),
  });
  const row = page.getByRole("row", { name: "handbook.md" });
  await expect(row.getByText("Processing")).toBeVisible();
  processingShown.resolve();
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 30_000 });

  await row.getByRole("link").click();
  const fileUrl = await page
    .getByRole("link", { name: "Open file" })
    .getAttribute("href");
  const file = await page.request.get(fileUrl ?? "");
  expect(await file.text()).toBe(contents);
});
