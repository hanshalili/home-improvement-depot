import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.skip(process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes", "The shop is off in this run.");

const sizesOn = (page: Page) => page.getByRole("group", { name: /^Size/ }).getByRole("radio");
const buyBox = (page: Page) => page.getByRole("complementary", { name: "Buy" });

test("a color shows its four sizes and its SKU, with 15% off the list price", async ({ page }) => {
  await page.goto("/products/countertops-half-lamp-years");
  const main = page.getByRole("main"), box = buyBox(page), title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Half-Lamp Years");
  await expect(main.getByText("SKU FS-1733", { exact: true })).toBeVisible();
  for (const [index, name] of ['26" x 110" $415.65', '36" x 110" Out of stock', '42" x 110" Out of stock', '52" x 110" Out of stock'].entries()) await expect(sizesOn(page).nth(index)).toHaveAccessibleName(name);
  await expect(sizesOn(page)).toHaveCount(4);
  await expect(box.getByText("-15%", { exact: true })).toBeVisible();
  await expect(box).toContainText("$415.65, 15% off the list price of $489.00");
  await expect(box.locator("s")).toHaveText("$489.00");

  await sizesOn(page).first().check();
  await expect(title).toHaveText("Half-Lamp Years");
  await expect(main.getByText("SKU FS-1733-26", { exact: true })).toBeVisible();
  await expect(box).toContainText("In stock");
  await box.getByRole("button", { name: 'Add to cart: Half-Lamp Years 26" x 110"' }).click();
  await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("$415.65");
});

test("a size that is out of stock is grayed out, and can be read but not put in the cart", async ({ page }) => {
  await page.goto("/products/countertops-half-lamp-years");
  const box = buyBox(page), gone = sizesOn(page).nth(3);
  await expect(page.locator("label").filter({ has: page.getByRole("radio", { name: /^52"/ }) })).toHaveAttribute("data-out", "true");
  await gone.check();
  await expect(box).toContainText("Out of stock");
  await expect(box).toContainText("$925.65");
  await expect(box.getByRole("button", { name: /Add to cart/ })).toHaveCount(0);
  await expect(box.getByRole("link", { name: "Ask about this size" })).toBeVisible();
});

test("a color without a deal shows its list price alone", async ({ page }) => {
  await page.goto("/products/countertops-elizabeth?size=fs-1401-36");
  await expect(buyBox(page)).toContainText("$689.00");
  await expect(buyBox(page).locator("s")).toHaveCount(0);
  await expect(buyBox(page)).not.toContainText("%");
});

const fill = (page: Page, items: Record<string, number>) => page.addInitScript((cart) => localStorage.setItem("hidepot-cart-v2", cart), JSON.stringify(items));
const FLOOR = "flooring-a001-luxury-vinyl-plank";

test("countertops say that they are pickup only, and how to arrange a delivery", async ({ page }) => {
  for (const path of ["/collections/countertops", "/products/countertops-elizabeth"]) {
    await page.goto(path);
    const note = page.getByRole("main").getByText("Local pickup only.");
    await expect(note).toBeVisible();
    await expect(note.getByRole("link", { name: "Contact us to arrange delivery" })).toHaveAttribute("href", "/contact");
  }
  await page.goto("/products/cabinets-white-shaker");
  await expect(page.getByText("Local pickup only.")).toHaveCount(0);
});

test("a cart of countertops is picked up, and a mixed cart can still have the rest delivered", async ({ page }) => {
  await fill(page, { "fs-1733-26": 2 });
  await page.goto("/cart");
  const form = page.getByRole("form", { name: "Request a quote" }), summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(form.getByText("Local pickup only.")).toBeVisible();
  await expect(form.getByRole("radio")).toHaveCount(0);
  await expect(form.getByLabel(/Delivery address/)).toHaveCount(0);
  await expect(page.getByText("SKU FS-1733-26")).toBeVisible();
  for (const text of ["List price$978.00", "Deals−$146.70", "Subtotal$831.30"]) await expect(summary).toContainText(text);
  await expect(summary).not.toContainText(/undefined|Your discount/);

  await fill(page, { "fs-1733-26": 1, [FLOOR]: 2 });
  await page.reload();
  await expect(form.getByRole("radio", { name: "Delivery", exact: true })).toBeChecked();
  await expect(form.getByText("The countertops in your cart are local pickup only.")).toBeVisible();
});

test("a size that went out of stock leaves the cart, and its name is said", async ({ page }) => {
  await fill(page, { "fs-1733-52": 1, "fs-1733-26": 1 });
  await page.goto("/cart");
  await expect(page.getByText('Half-Lamp Years 52" x 110" is out of stock, so it was taken out of your cart.')).toBeVisible();
  await expect(page.getByText("SKU FS-1733-26")).toBeVisible();
});

test("the list shows the deal, and a size that is out of stock has no Add to cart", async ({ page }) => {
  await page.goto("/collections/countertops?view=list");
  const row = page.getByRole("article").filter({ hasText: "Half-Lamp Years" });
  await expect(row).toContainText("-15%");
  await expect(row).toContainText("In stock in some sizes");
  await page.goto("/collections/countertops?view=list&width=52");
  const gone = page.getByRole("article").filter({ hasText: "Half-Lamp Years" });
  await expect(gone).toContainText("SKU FS-1733-52");
  await expect(gone).toContainText("Out of stock");
  await expect(gone.getByRole("button", { name: /Add to cart/ })).toHaveCount(0);
});

test("a typed SKU opens its size, and ordering by code never adds a size that is out of stock", async ({ page }) => {
  await page.goto("/search?q=FS-1733-26");
  await expect(page.getByRole("main").getByRole("link", { name: /Half-Lamp Years/ })).toHaveAttribute("href", "/products/countertops-half-lamp-years?size=fs-1733-26");
  await expect(page.getByRole("main")).not.toContainText("comes in 1 color");
  await page.goto("/order");
  await page.getByRole("textbox", { name: "Your list" }).fill("FS-1733-26 x2\nFS-1733-52 x1");
  await page.getByRole("button", { name: "Check my list" }).click();
  const list = page.getByRole("region", { name: "Your checked list" });
  await expect(list.getByRole("heading", { name: "1 line ready" })).toBeVisible();
  await expect(list.getByRole("listitem").filter({ hasText: "FS-1733-52" })).toContainText("Out of stock");
});

test("the longer Spanish words stay inside the buy box and the bar on a phone", async ({ page, context, baseURL }) => {
  test.skip(process.env.SITE_SPANISH !== "true", "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  await page.goto("/products/countertops-half-lamp-years?size=fs-1733-52");
  const box = page.getByRole("complementary", { name: "Comprar" });
  await expect(box.getByRole("link", { name: /^Contáctenos/ })).toBeVisible();
  expect(await box.evaluate((area) => area.scrollWidth <= area.clientWidth), "the buy box").toBe(true);
  const name = page.getByText("Half-Lamp Years", { exact: true }).and(page.locator("strong"));
  if (await name.isVisible()) expect(await name.evaluate((text) => text.scrollWidth <= text.clientWidth), "the name in the bar").toBe(true);
});
