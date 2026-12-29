import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.getByRole("heading", { name: "Good projects start here." })).toBeVisible();
}

test("the owner invites a helper, sees their changes and removes them", async ({ page, browser }) => {
  test.skip(process.env.E2E_ISOLATED !== "true", "Requires the isolated browser-test database.");
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  const email = /^Email: (.+)$/m.exec(source)![1], password = /^Password: (.+)$/m.exec(source)![1];
  const database = new DatabaseSync(process.env.DATABASE_PATH!);
  database.exec("DELETE FROM rate_limits"); database.close();
  const helper = { email: `helper-${test.info().project.name}@example.test`, password: `${password}-helper` };
  await signIn(page, email, password);
  await page.getByRole("tab", { name: "Sign-in & people" }).click();
  await page.getByText("People with access (1)").click();
  const card = page.locator("details", { has: page.locator("summary", { hasText: "People with access" }) });
  await card.getByLabel("Their name").fill("Sample Helper");
  await card.getByLabel("Their email").fill(helper.email);
  await card.getByLabel("Your password").fill(password);
  await card.getByRole("button", { name: "Make an invitation link" }).click();
  const link = await card.getByLabel("Invitation link").inputValue();
  expect((await new AxeBuilder({ page }).include("details[open]").analyze()).violations).toEqual([]);
  if (process.env.E2E_PICTURES) await card.screenshot({ path: `${process.env.E2E_PICTURES}/people-${test.info().project.name}.png` });

  const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL });
  const theirs = await context.newPage();
  await theirs.goto(link);
  await expect(theirs.getByRole("heading", { name: "Choose your password." })).toBeVisible();
  await theirs.getByLabel("New password (at least 14 characters)").fill(helper.password);
  await theirs.getByLabel("Repeat new password").fill(helper.password);
  await theirs.getByRole("button", { name: "Save new password" }).click();
  await expect(theirs.getByText(/^You're in/)).toBeVisible();
  await signIn(theirs, helper.email, helper.password);
  await expect(theirs.getByText(/^People with access/)).toHaveCount(0);
  await expect(theirs.getByRole("tab", { name: /Customers/ })).toHaveCount(0);
  await theirs.getByRole("tab", { name: /Products/ }).click();
  const hide = theirs.getByRole("button", { name: /^Hide / }).first();
  const name = (await hide.getAttribute("aria-label"))!.replace("Hide ", "");
  await hide.click();
  await theirs.getByRole("button", { name: `Publish ${name}`, exact: true }).first().click();
  await expect(theirs.getByRole("button", { name: `Hide ${name}`, exact: true }).first()).toBeVisible();

  await page.reload();
  await page.getByRole("tab", { name: "Sign-in & people" }).click();
  await page.getByText("People with access (2)").click();
  await expect(card.getByRole("list", { name: "Recent changes" })).toContainText(`Sample Helper changed the visibility of ${name}`);
  await card.getByRole("button", { name: "Remove Sample Helper" }).click();
  await card.getByRole("button", { name: "Yes, remove Sample Helper" }).click();
  await expect(page.getByText("People with access (1)")).toBeVisible();
  await theirs.reload();
  await expect(theirs.getByRole("button", { name: /Sign in/ })).toBeVisible();
  await context.close();
});
