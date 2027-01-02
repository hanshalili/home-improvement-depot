import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes", "Only for the shop as customers will get it.");
const fits = (width: number) => document.documentElement.scrollWidth <= width + 1;

test("a customer fills a cart and sends a quote request that the store can read", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto("/products/cabinets-gray-shaker");
  const box = page.getByRole("complementary", { name: "Buy" });
  await expect(box).toContainText("Request price");
  // Nothing to type: a product with no known size goes straight into the cart.
  await expect(page.getByRole("textbox", { name: /^(Width|Height|Depth|Length)$/ })).toHaveCount(0);
  await box.getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Gray Shaker");
  await page.goto("/products/countertops-karatagin");
  await page.getByRole("radio", { name: /^26"/ }).check();
  await box.getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Karatagin");
  await page.goto("/cart");
  await expect(page.getByRole("complementary", { name: "Order summary" })).toContainText("Subtotal$489.00");
  await expect(page.getByRole("main")).not.toContainText(/sample|sign in/i);
  const form = page.getByRole("form", { name: "Request a quote" });
  const name = `Launch ${testInfo.project.name}`;
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill("launch@example.test");
  await form.getByText("Pick up at the showroom").click();
  await form.getByLabel(/^Job name or PO number/).fill("Smith kitchen");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Check my order" }).click();
  const check = page.getByRole("dialog", { name: "Check your order" });
  await expect(check).toContainText("2 pieces");
  await expect(check).toContainText("Gray Shaker has no size yet.");
  await check.getByRole("checkbox", { name: "Toe kick" }).check();
  expect((await new AxeBuilder({ page }).include("dialog[open]").analyze()).violations).toEqual([]);
  // Going back keeps the form and what was ticked, and nothing has been sent.
  await check.getByRole("button", { name: "Go back and change something" }).click();
  await expect(check).toHaveCount(0);
  await expect(form.getByLabel("Your name")).toHaveValue(name);
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(check.getByRole("checkbox", { name: "Toe kick" })).toBeChecked();
  await check.getByRole("button", { name: "Send quote request" }).click();
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeVisible();
  // The page is much shorter now, and the customer must land on the confirmation, not the footer.
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeInViewport();

  // The order stays on this device under its job name, and one tap fills the cart again.
  await page.getByRole("link", { name: "See your saved orders" }).click();
  const saved = page.getByRole("main").locator("li").filter({ has: page.getByRole("heading", { name: "Smith kitchen" }) });
  await expect(saved).toContainText(/Sent .*, reference HID-/);
  await expect(saved).toContainText("Karatagin");
  await saved.getByRole("button", { name: "Order again: Smith kitchen" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("main").getByLabel(/^Quantity of .*Karatagin/)).toHaveValue("1");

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
  await expect(request).toContainText("Gray Shaker");
  await expect(request).toContainText("Karatagin");
  await expect(request).toContainText(/Job name or PO number\s*Smith kitchen/);
  await expect(request).toContainText(/Also asked us to quote\s*Toe kick/);
  // The store sets the pickup time and gets the words to send from its own phone or email.
  const ready = owner.getByRole("region", { name: "Pickup or delivery time" });
  await expect(ready.getByLabel("What")).toHaveValue("pickup");
  await ready.getByLabel("Day").fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  await ready.getByLabel("From").fill("09:00");
  await ready.getByLabel("To").fill("12:00");
  await ready.getByRole("button", { name: "Save" }).click();
  await expect(ready).toContainText(/is ready\. Pick it up on \w+, \w+ \d+, between 9 AM and 12 PM at 3751 S Dogwood Rd/);
  await expect(ready.getByRole("link", { name: "Email the customer" })).toHaveAttribute("href", /^mailto:launch@example\.test\?subject=Your%20order%20HID-/);
  await expect(ready.getByRole("link", { name: "Text the customer" })).toHaveCount(0);
  expect((await new AxeBuilder({ page: owner }).include("section[aria-label='Pickup or delivery time']").analyze()).violations).toEqual([]);
  expect(await owner.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await owner.context().close();
});

test("nothing is sorted by price while the store shows no prices", async ({ page }) => {
  await page.goto("/collections/hardware");
  await expect(page.getByLabel("Sort products").locator("option")).toHaveText(["Featured", "Name: A to Z", "Name: Z to A"]);
});

test("no page shows a sample, a price the store has not given or an account, and every page passes the accessibility check", async ({ page }) => {
  test.setTimeout(120_000);
  expect((await page.goto("/account/confirm"))!.status()).toBe(404);
  for (const path of ["/", "/products", "/search?q=sink", "/collections/cabinets", "/collections/countertops", "/collections/flooring", "/collections/hardware", "/collections/fixtures", "/collections/outdoor-living", "/products/cabinets-white-shaker", "/design-services", "/about", "/contact", "/quote", "/cart", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/samples? (price|for testing)|Create account|Forgot your password/);
    // The store has given prices and stock for its countertops only.
    if (!["/products", "/collections/countertops"].includes(path)) await expect(page.locator("body")).not.toContainText(/\$\d|In stock/);
    expect(await page.evaluate(fits, page.viewportSize()!.width), `${path} fits the screen`).toBe(true);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(violations.map(({ id, nodes }) => ({ path, id, target: nodes[0].target }))).toEqual([]);
  }
});

test("the store renames a product in the dashboard, customers see it, and the original comes back", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "One shared product list, so only one device changes it");
  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  const open = async (name: string) => {
    await owner.getByRole("tab", { name: /^Products/ }).click();
    await owner.getByLabel("Search products").fill(name);
    await owner.getByRole("button", { name: `Edit ${name}`, exact: true }).first().click();
    return owner.getByRole("form", { name: `Edit ${name}` });
  };
  const save = async () => {
    await owner.getByRole("button", { name: "Save product" }).click();
    await expect(owner.getByRole("status")).toContainText("is saved");
  };
  let form = await open("Gray Shaker");
  await form.getByLabel("Name", { exact: true }).fill("Storm Gray Shaker");
  await form.getByLabel("Description").fill("Gray doors with a simple frame.");
  await form.getByLabel("Add a photo").setInputFiles("app/icon.png");
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/editor.png`, fullPage: true });
  await save();
  await page.goto("/products/cabinets-gray-shaker");
  await expect(page.getByRole("heading", { level: 1, name: "Storm Gray Shaker" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Gray doors with a simple frame.");
  await expect(page.getByRole("main")).not.toContainText(/\$\d|Sample price/);
  await page.goto("/search?q=storm");
  await expect(page.getByRole("link", { name: /Storm Gray Shaker/ })).toBeVisible();
  form = await open("Storm Gray Shaker");
  await form.getByRole("button", { name: "Use the original name, text and photos" }).click();
  await save();
  await page.goto("/products/cabinets-gray-shaker");
  await expect(page.getByRole("heading", { level: 1, name: "Gray Shaker" })).toBeVisible();
  await owner.context().close();
});

test("Sign in says accounts are coming soon, with no form to fill in", async ({ page }) => {
  await page.goto("/products");
  const link = page.getByRole("banner").getByRole("link", { name: "Sign in" });
  if (page.viewportSize()!.width > 1000) {
    await link.click();
    const panel = page.getByRole("dialog", { name: "Your account" });
    await expect(panel.getByRole("heading", { name: "Accounts are coming soon" })).toBeFocused();
    await expect(panel.getByRole("textbox")).toHaveCount(0);
    // The panel fades in, and a half-faded letter is not what customers read.
    await panel.evaluate((shown) => Promise.all(shown.getAnimations().map((animation) => animation.finished)));
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    expect((await page.getByRole("search").boundingBox())!.width).toBeLessThanOrEqual(400);
  } else await link.click();
  await page.goto("/account");
  await expect(page.getByRole("main").getByRole("heading", { name: "Accounts are coming soon" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(fits, page.viewportSize()!.width)).toBe(true);
  for (const path of ["/api/account/signup", "/api/account/login", "/api/account/password-reset"]) expect((await page.request.post(path, { data: {}, headers: { Origin: new URL(page.url()).origin } })).status()).toBe(404);
  await page.getByRole("main").getByRole("link", { name: "Shop all products" }).click();
  await expect(page).toHaveURL(/\/products$/);
});
