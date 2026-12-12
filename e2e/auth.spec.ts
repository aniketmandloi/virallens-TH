import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const password = "correct horse";

test("a visitor signs up, signs out and signs back in", async ({
  page,
  baseURL,
}) => {
  const email = `${randomUUID()}@example.com`;
  const emailField = page.getByLabel("Email");
  const passwordField = page.getByLabel("Password");
  const privateHeading = page.getByRole("heading", {
    name: "Chat with your documents",
  });

  await page.goto("/");
  await expect(page).toHaveURL("/sign-in");

  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/sign-up");
  await emailField.fill(email);
  await passwordField.fill("1234567");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.getByText("must be at least 8 characters")).toBeVisible();

  await expect(emailField).toHaveValue(email);
  await passwordField.fill(password);
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/");
  await expect(privateHeading).toBeVisible();

  // Signing out replaces the current history entry, so after this second visit the back button
  // reaches the first one.
  const privatePage = await page.goto("/?visit=2");
  expect(privatePage?.headers()["cache-control"]).toContain("no-store");
  await expect(privateHeading).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  const backTarget = await page.goBack();
  expect(backTarget?.request().redirectedFrom()?.url()).toBe(
    new URL("/", baseURL).href,
  );
  await expect(page).toHaveURL("/sign-in");
  await expect(privateHeading).toBeHidden();

  await emailField.fill(email);
  await passwordField.fill("wrong horse");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong email or password.")).toBeVisible();

  await passwordField.fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await expect(privateHeading).toBeVisible();
});
