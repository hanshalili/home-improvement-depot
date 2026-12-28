import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("with the test shop off", () => {
  test.skip(process.env.SHOP_PREVIEW === "true", "The test shop is on in this run.");
  test("nothing from the shop is reachable", async ({ page }) => {
    for (const path of ["/shop", "/shop/hid-ws-b36", "/cart", "/account"]) expect((await page.goto(path))!.status()).toBe(404);
    await page.goto("/products/cabinets-white-shaker");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('a[href="/shop"], a[href="/cart"], a[href="/account"]')).toHaveCount(0);
  });
});

test.describe("with the test shop on", () => {
test.skip(process.env.SHOP_PREVIEW !== "true", "The test shop is off in this run.");
test("a customer sees the discount the store set, on every page and in the cart", async ({ page, browser }, testInfo) => {
  const name = `Shop ${testInfo.project.name}`;
  await page.goto("/shop");
  const row = page.getByRole("listitem").filter({ hasText: "HID-WS-SPB9" });
  await expect(row).toContainText("$336.62");
  await expect(row).not.toContainText("You save");

  await page.goto("/account");
  const form = page.getByRole("form", { name: "Create an account" });
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill(`shop-${testInfo.project.name}@example.test`);
  await form.getByLabel(/^Password/).fill(randomBytes(12).toString("base64url"));
  await form.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Regular prices", { exact: true })).toBeVisible();

  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  await owner.getByRole("tab", { name: /^Customers/ }).click();
  await owner.getByLabel(`Discount percentage for ${name}`).fill("20");
  await owner.getByRole("button", { name: `Save discount for ${name}` }).click();
  await expect(owner.getByRole("status")).toContainText("Customer discount saved.");
  await owner.context().close();

  await page.goto("/shop");
  await expect(row).toContainText("$269.30");
  await expect(row.locator("s")).toContainText("$336.62");
  await expect(row).toContainText("You save $67.32 (20% off)");
  await row.getByRole("button", { name: /^Increase quantity/ }).click();
  await row.getByRole("button", { name: /^Add .* to cart$/ }).click();
  await expect(row.getByRole("status")).toContainText("2 in your cart.");
  await row.getByRole("heading").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pull-Out Spice Base");
  await page.getByRole("button", { name: "Next image" }).click();
  await expect(page.getByRole("button", { name: /^View image 2/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Add .* to cart$/ }).click();
  await page.getByRole("link", { name: "My cart, 3 items" }).click();
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary).toContainText("$1,009.86");
  await expect(summary).toContainText("$807.90");
  await page.reload();
  await expect(summary).toContainText("$807.90");

  await page.goto("/account");
  await expect(page.getByText("20% off", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();
  await page.goto("/cart");
  await expect(summary).not.toContainText("Your discount");
});

for (const route of ["/shop", "/shop/hid-ws-b36", "/cart", "/account"]) {
  test(`shop accessibility on ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) }))).toEqual([]);
  });
}
});
