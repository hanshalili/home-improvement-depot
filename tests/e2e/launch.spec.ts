import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes", "Only for the shop as customers will get it.");
const fits = (width: number) => document.documentElement.scrollWidth <= width + 1;

test("a customer fills a cart and sends a quote request that the store can read", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto("/collections/cabinets");
  await page.getByRole("link", { name: "Choose a size of Gray Shaker", exact: true }).click();
  const box = page.getByRole("complementary", { name: "Buy" });
  await expect(box).toContainText("Request price");
  await page.getByLabel("Width").fill("36");
  await page.getByLabel("Height").fill("34.5");
  await box.getByRole("button", { name: /^Add .* to cart$/ }).click();
  await expect(page.getByRole("dialog")).toContainText('36"W x 34-1/2"H');
  await page.goto("/products/cabinets-white-shaker");
  await page.getByLabel("Not sure, help me choose").check();
  await box.getByRole("button", { name: /^Add .* to cart$/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Size: Not sure yet");
  await page.goto("/cart");
  await expect(page.getByRole("complementary", { name: "Order summary" })).toContainText("To be quoted");
  await expect(page.getByRole("main")).not.toContainText(/sample|sign in/i);
  const form = page.getByRole("form", { name: "Request a quote" });
  const name = `Launch ${testInfo.project.name}`;
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill("launch@example.test");
  await form.getByText("Pick up at the showroom").click();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Send quote request" }).click();
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeVisible();
  // The page is much shorter now, and the customer must land on the confirmation, not the footer.
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeInViewport();

  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  await expect(owner.getByRole("tab", { name: "Price list" })).toBeVisible();
  await expect(owner.getByRole("tab", { name: /^Customers/ })).toHaveCount(0);
  await owner.getByRole("button", { name: new RegExp(name) }).click();
  const request = owner.getByRole("region", { name: "Quote request" });
  await expect(request).toContainText('requested size 36"W x 34-1/2"H');
  await expect(request).toContainText("Size: Not sure yet");
  await owner.context().close();
});

test("no page shows a sample, a price or an account, and every page passes the accessibility check", async ({ page }) => {
  test.setTimeout(120_000);
  expect((await page.goto("/account"))!.status()).toBe(404);
  for (const path of ["/", "/products", "/search?q=sink", "/collections/cabinets", "/collections/countertops", "/collections/flooring", "/collections/hardware", "/collections/fixtures", "/collections/outdoor-living", "/products/cabinets-white-shaker", "/design-services", "/about", "/contact", "/quote", "/cart", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/samples? (price|for testing)|\$\d|In stock|Sign in/);
    expect(await page.evaluate(fits, page.viewportSize()!.width), `${path} fits the screen`).toBe(true);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(violations.map(({ id, nodes }) => ({ path, id, target: nodes[0].target }))).toEqual([]);
  }
});
