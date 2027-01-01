import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.skip(process.env.SHOP_PREVIEW !== "true", "Customer accounts are off in this run.");
const newPassword = () => `four easy words ${randomBytes(6).toString("hex")}`;
const isPhone = (page: Page) => page.viewportSize()!.width < 1001;
const violations = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) }));
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
/** The test shop shows the email on the page, because it never sends one. */
const emailedLink = (page: Page, kind: string) => page.getByRole("link", { name: new RegExp(`/account/${kind}#`) }).getAttribute("href");

async function register(page: Page, email: string, password: string) {
  await page.getByRole("button", { name: "Register", exact: true }).click();
  const form = page.getByRole("form", { name: "Create an account" });
  await form.getByLabel("Your name").fill("Maria Lopez");
  await form.getByLabel("Email address").fill(email);
  await form.getByLabel("Phone number").fill("(760) 555-0100");
  await form.getByLabel("Password", { exact: true }).fill(password);
  await form.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
}

test("a customer registers, confirms, signs out, forgets the password and gets back in", async ({ page, browser }, testInfo) => {
  const email = `flow-${testInfo.project.name}@example.test`, password = newPassword(), next = newPassword();
  await page.goto("/products/cabinets-white-shaker");
  await page.getByRole("link", { name: "Sign in" }).click();
  // A computer opens a panel over the page; a phone gets a page of its own.
  if (isPhone(page)) await expect(page).toHaveURL(/\/account$/);
  else { await expect(page.getByRole("dialog", { name: "Your account" }).getByLabel("Email address")).toBeFocused(); await expect(page).toHaveURL(/white-shaker$/); }
  await register(page, email, password);
  expect(await fits(page)).toBe(true);
  const link = (await emailedLink(page, "confirm"))!;

  // Someone else's browser cannot finish the account without the password.
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(link);
  await stranger.getByRole("button", { name: "Confirm my email" }).click();
  await expect(stranger.getByLabel("Password", { exact: true })).toBeVisible();
  await stranger.context().close();

  await page.goto(link);
  expect(await violations(page)).toEqual([]);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText(`Maria Lopez, ${email}`)).toBeVisible();
  await expect(page.getByRole("link", { name: "My account" })).toBeVisible();

  // What someone typed in a form does not stay for the next person.
  const notes = page.getByLabel(/^Anything we should know/);
  await page.goto("/send-list");
  await notes.fill("The gate code is 4411.");
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();
  await page.goto("/send-list");
  await expect(notes).toHaveValue("");
  await page.goto("/account");
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await page.getByRole("form", { name: "Forgot your password?" }).getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto((await emailedLink(page, "reset"))!);
  await page.getByRole("textbox", { name: "New password" }).fill(next);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Your new password is saved, and every device was signed out.")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Go to sign in" }).click();
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email address").fill(email);
  await form.getByLabel("Password", { exact: true }).fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(form.getByRole("alert")).toContainText("The email or password is incorrect.");
  await form.getByLabel("Password", { exact: true }).fill(next);
  await form.getByRole("button", { name: "Show password" }).click();
  await expect(form.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`Maria Lopez, ${email}`)).toBeVisible();
});

test("a customer changes their details and email, then deletes the account", async ({ page }, testInfo) => {
  const email = `settings-${testInfo.project.name}@example.test`, moved = `moved-${email}`, password = newPassword();
  await page.goto("/account");
  await register(page, email, password);
  await page.goto((await emailedLink(page, "confirm"))!);
  await page.getByRole("button", { name: "Confirm my email" }).click();

  await page.getByText("Name and phone").click();
  const details = page.getByRole("form", { name: "Name and phone" });
  await expect(details.getByLabel("Phone number")).toHaveValue("(760) 555-0100");
  await details.getByLabel("Your name").fill("Maria L. Lopez");
  await details.getByLabel("Phone number").fill("123");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByText("Enter a full phone number, or leave it empty.")).toBeVisible();
  await details.getByLabel("Phone number").fill("");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByRole("status")).toHaveText("Saved.");
  await expect(page.getByText(`Maria L. Lopez, ${email}`)).toBeVisible();

  await page.getByText("Change email", { exact: true }).click();
  const change = page.getByRole("form", { name: "Change email" });
  await change.getByLabel("New email address").fill(moved);
  await change.getByLabel("Current password", { exact: true }).fill(password);
  await change.getByRole("button", { name: "Send me a link" }).click();
  await expect(change.getByText(/^We sent a link to your new address/)).toBeVisible();
  expect(await violations(page)).toEqual([]);
  expect(await fits(page)).toBe(true);
  await page.goto((await emailedLink(page, "email"))!);
  await page.getByRole("button", { name: "Confirm my new email" }).click();
  await page.getByRole("link", { name: "Go to your account" }).click();
  await expect(page.getByText(`Maria L. Lopez, ${moved}`)).toBeVisible();

  await page.getByText("Delete account", { exact: true }).click();
  const remove = page.getByRole("form", { name: "Delete account" });
  await remove.getByLabel("Current password", { exact: true }).fill(password);
  await remove.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();
});

test("the sign in panel closes by keyboard and by pressing elsewhere, and signing in updates the cart", async ({ page }, testInfo) => {
  test.skip(isPhone(page), "A phone uses the account page.");
  const email = `panel-${testInfo.project.name}@example.test`, password = newPassword();
  await page.goto("/account");
  await register(page, email, password);
  await page.goto((await emailedLink(page, "confirm"))!);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();

  await page.evaluate(() => localStorage.setItem("hidepot-cart-v2", JSON.stringify({ "hid-ws-b12": 2 })));
  await page.goto("/cart");
  const trigger = page.getByRole("banner").getByRole("link", { name: "Sign in" }), panel = page.getByRole("dialog", { name: "Your account" });
  await trigger.click();
  await expect(panel).toBeVisible();
  await page.waitForTimeout(300);
  expect(await violations(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(panel).toBeHidden();

  await trigger.click();
  await panel.getByLabel("Email address").fill(email);
  await panel.getByLabel("Password", { exact: true }).fill(password);
  await panel.getByRole("button", { name: "Sign in" }).last().click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("form", { name: "Request a quote" }).getByLabel("Email address")).toHaveValue(email);
});

test("the search box leaves room, and the header fits every width in both languages", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Every width is checked once.");
  // A full cart shows the widest number, which must not push the menu button to a second row.
  await page.addInitScript(() => localStorage.setItem("hidepot-cart-v2", JSON.stringify(Object.fromEntries(Array.from({ length: 60 }, (_, line) => [`line-${line}`, 1])))));
  for (const language of ["en", "es"]) {
    await page.context().addCookies([{ name: "hid_lang", value: language, url: process.env.E2E_BASE_URL! }]);
    for (const width of [320, 344, 360, 380, 390, 430, 768, 1001, 1100, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/products");
      await expect(page.locator(".header-count")).toBeVisible();
      expect(await fits(page), `${language} ${width}`).toBe(true);
      const row = await page.locator(".header-top").evaluate((top) => [".brand", ".header-links", ".menu-toggle"].map((part) => top.querySelector(part)!.getBoundingClientRect()).filter(({ width: shown }) => shown).map((box) => Math.round(box.top + box.height / 2)));
      expect(Math.max(...row) - Math.min(...row), `${language} ${width} stays on one line`).toBeLessThan(12);
      if (width > 1000) expect((await page.getByRole("search").boundingBox())!.width).toBeLessThanOrEqual(400);
    }
  }
});
