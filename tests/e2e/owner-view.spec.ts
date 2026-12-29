import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const EXAMPLE = /Example\. Needs/;

test.skip(process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes", "The shop is off in this run.");

/** Waits until the page answers to clicks, which takes a moment longer on Cloudflare than here. */
async function visit(page: Page, path: string) { await page.goto(path, { waitUntil: "networkidle" }); }
async function signIn(page: Page) {
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await visit(page, "/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.getByRole("link", { name: "Edit on the shop" }).click();
  await expect(page.getByRole("region", { name: "Owner view" })).toBeVisible();
  await page.waitForLoadState("networkidle");
}
async function clean(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}
const panel = (page: Page, name: string) => page.getByRole("form", { name, exact: true });

test("customers get none of the owner's controls, and cannot save without the sign-in", async ({ page, request }) => {
  for (const path of ["/", "/collections/hardware", "/products/hardware-srz24-cabinet-handle", "/search?q=sink"]) {
    const html = await (await request.get(path)).text();
    expect(html).not.toContain("Owner view");
    expect(html).not.toContain('"hidden":[');
    await visit(page, path);
    await expect(page.getByRole("region", { name: "Owner view" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  }
  await page.context().addCookies([{ name: "hid_owner", value: "a".repeat(43), url: page.url() }]);
  await page.reload();
  await expect(page.getByRole("region", { name: "Owner view" })).toHaveCount(0);
  const refused = await page.evaluate(async () => (await fetch("/api/admin/products/hardware-srz24-cabinet-handle", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" })).status);
  expect(refused).toBe(401);
});

test("the owner changes a price, stock and photo on the product page, and undoes it", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await signIn(page);
  const visitor = await (await browser.newContext()).newPage(), path = "/products/hardware-srz24-cabinet-handle";
  await visitor.goto(path);
  const before = await visitor.getByRole("complementary", { name: "Buy" }).innerText();
  await visit(page, path);
  const name = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  const buttonName = `Edit ${name}`;
  await page.getByRole("button", { name: buttonName, exact: true }).click();
  const form = panel(page, buttonName);
  await expect(form.getByLabel(`Price of ${name}`)).toBeVisible();
  await clean(page);
  await form.getByLabel(`Price of ${name}`).fill("twelve");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("should look like 189");
  await form.getByLabel(`Price of ${name}`).fill("31.75");
  await form.getByLabel(`Stock of ${name}`).selectOption("in stock");
  await form.getByLabel("Replace photo 1").setInputFiles("app/icon.png");
  await expect(form.getByRole("img", { name: `Photo 1 of ${name}` })).toHaveAttribute("src", /^\/photos\//);

  // Leaving by accident asks first.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("region", { name: "Owner view" })).toContainText(`${name} is saved.`);
  await expect(page.getByRole("complementary", { name: "Buy" })).toContainText("$31.75");
  // The page title is swapped while the page refreshes.
  await expect(page).toHaveTitle(new RegExp(name));
  await clean(page);
  await visitor.reload();
  await expect(visitor.getByRole("complementary", { name: "Buy" })).toContainText("$31.75");
  await expect(visitor.getByRole("complementary", { name: "Buy" })).toContainText("In stock");
  await expect(visitor.locator('.product-main-image img[src^="/photos/"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("region", { name: "Owner view" })).toContainText("is back as it was");
  await visitor.reload();
  expect(await visitor.getByRole("complementary", { name: "Buy" }).innerText()).toBe(before);
  await expect(visitor.locator('.product-main-image img[src^="/photos/"]')).toHaveCount(0);
  await visitor.context().close();
});

test("one size of a cabinet is found and changed, and the rest stay as they were", async ({ page }) => {
  await signIn(page);
  await visit(page, "/search?q=b36");
  await page.getByRole("main").getByRole("link", { name: /^Slim Shaker Oak/ }).click();
  await expect(page).toHaveURL(/\/products\/cabinets-slim-shaker-oak\?size=/);
  await page.getByRole("button", { name: "Edit Slim Shaker Oak", exact: true }).click();
  const form = panel(page, "Edit Slim Shaker Oak");
  // It opens on the size the owner was looking at.
  await expect(form.getByLabel("Find a size")).toHaveValue('Base Cabinet 36"');
  await expect(form.getByLabel(/^Price of /)).toHaveCount(1);
  const other = form.getByLabel(/^Price of Wall/).first();
  await form.getByLabel('Price of Base Cabinet 36"').fill("205");
  await form.getByRole("button", { name: /^Show all/ }).click();
  await expect(other).toHaveValue("");
  await clean(page);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Buy" })).toContainText("$205.00");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("complementary", { name: "Buy" })).not.toContainText("$205.00");
});

test("the owner adds a product with a name and a category, hides it, and finds it again", async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000);
  const name = `Sample Slab View ${testInfo.project.name}`, slug = `countertops-sample-slab-view-${testInfo.project.name}`;
  await signIn(page);
  await visit(page, "/collections/countertops");
  await page.getByRole("button", { name: "Add a product" }).click();
  const adding = panel(page, "Add a product");
  await expect(adding.getByLabel("Category")).toHaveValue("countertops");
  await clean(page);
  await adding.getByLabel("Name").fill(name);
  await adding.getByRole("button", { name: "Add and continue" }).click();
  const form = panel(page, `Edit ${name}`);
  await form.getByLabel("Add photos").setInputFiles("app/icon.png");
  await expect(form.getByRole("img", { name: `Photo 2 of ${name}` })).toBeVisible();
  await form.getByRole("button", { name: "Sell it in several sizes" }).click();
  await form.getByLabel("Size name").fill("Small slab");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("Give Small slab a code");
  await form.getByLabel("Code").fill("SV-1");
  await form.getByLabel("Price of Small slab").fill("250");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  const bar = page.getByRole("region", { name: "Owner view" });
  await expect(bar).toContainText(`${name} is saved.`);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/products/${slug}`);
  await expect(visitor.getByRole("main")).toContainText("$250.00");
  await visitor.goto(`/search?q=${encodeURIComponent(name)}`);
  await expect(visitor.getByRole("link", { name }).first()).toBeVisible();

  await bar.getByRole("link", { name: "See it" }).click();
  await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  await form.getByLabel("Show this product to customers").uncheck();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(bar).toContainText("Customers cannot see it.");
  expect((await visitor.goto(`/products/${slug}`))!.status()).toBe(404);
  await bar.getByRole("button", { name: /^Hidden/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  await form.getByLabel("Show this product to customers").check();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(bar).toContainText("The shop now shows it.");
  expect((await visitor.goto(`/products/${slug}`))!.status()).toBe(200);

  await visit(page, "/collections/countertops");
  await expect(page.getByText(EXAMPLE).first()).toBeVisible();
  await page.getByRole("button", { name: "See as customer" }).click();
  // Nothing made up is left, on this page or the next ones, until editing is back on.
  await expect(page.getByText(EXAMPLE)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  for (const path of ["/contact", "/delivery-returns", "/products/flooring-a001-luxury-vinyl-plank"]) {
    await visit(page, path);
    await expect(page.getByRole("button", { name: "Back to editing" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Example\. Needs|\$000/);
    await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  }
  await visit(page, "/collections/countertops");
  await page.getByRole("button", { name: "Back to editing" }).click();
  await expect(page.getByText(EXAMPLE).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit / }).first()).toBeVisible();
  expect(await page.evaluate(async (id) => (await fetch(`/api/admin/products/${id}`, { method: "DELETE" })).status, slug)).toBe(200);
  await visitor.context().close();
});

test("the price list page has no accessibility errors", async ({ page }) => {
  await signIn(page);
  await visit(page, "/admin");
  await page.getByRole("tab", { name: "Price list" }).click();
  await clean(page);
});
