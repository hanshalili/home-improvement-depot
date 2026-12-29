import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Sign in/ }).click();
}
async function changeLogin(page: Page, email: string, current: string, next: string, repeat = next) {
  await page.getByLabel("Sign-in email").fill(email);
  await page.getByLabel("Current password").fill(current);
  await page.getByLabel("New password (at least 14 characters)").fill(next);
  await page.getByLabel("Repeat new password").fill(repeat);
  await page.getByRole("button", { name: "Save new sign-in" }).click();
}

test("a new owner takes over the dashboard sign-in", async ({ page }) => {
  // Uses the disposable database from npm run test:e2e, never a developer's own login.
  test.skip(process.env.E2E_ISOLATED !== "true", "Requires the isolated browser-test database.");
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  const email = /^Email: (.+)$/m.exec(source)![1], password = /^Password: (.+)$/m.exec(source)![1];
  const next = { email: "new-owner@example.test", password: `${password}-new` };
  await signIn(page, email, password);
  await page.getByRole("tab", { name: "Sign-in & people" }).click();
  await page.getByText("Change sign-in email or password").click();
  await changeLogin(page, next.email, password, next.password, "a-different-password");
  await expect(page.getByText("The new passwords do not match.")).toBeVisible();
  expect((await new AxeBuilder({ page }).include("details").analyze()).violations).toEqual([]);
  await changeLogin(page, next.email, password, next.password);
  await expect(page.getByText(/^Saved\. Sign in with new-owner@example\.test/)).toBeVisible();
  try {
    await page.getByRole("button", { name: "Sign out" }).click();
    await signIn(page, email, password);
    await expect(page.getByText("The email or password is incorrect.")).toBeVisible();
    await signIn(page, next.email, next.password);
    await expect(page.getByRole("heading", { name: "Good projects start here." })).toBeVisible();
  } finally {
    // Later tests in this run sign in with the original details.
    await page.getByRole("tab", { name: "Sign-in & people" }).click();
    await page.getByText("Change sign-in email or password").click();
    await changeLogin(page, email, next.password, password);
    await expect(page.getByText(/^Saved\. Sign in with browser-owner@example\.test/)).toBeVisible();
  }
});
