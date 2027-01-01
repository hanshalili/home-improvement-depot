import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";

test.describe("with the test shop off", () => {
  test.skip(process.env.SHOP_PREVIEW === "true" || process.env.SHOP_MODE === "quotes", "The shop is on in this run.");
  test("nothing from the shop is reachable", async ({ page }) => {
    for (const path of ["/cart", "/account"]) expect((await page.goto(path))!.status()).toBe(404);
    await page.goto("/products/cabinets-white-shaker");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('a[href="/cart"], a[href="/account"]')).toHaveCount(0);
  });
});

test.describe("with the test shop on", () => {
test.skip(process.env.SHOP_PREVIEW !== "true", "The test shop is off in this run.");
async function signInOwner(browser: Browser) {
  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  await expect(owner.getByRole("tab", { name: /^Customers/ })).toBeVisible();
  return owner;
}
async function createAccount(page: Page, name: string, email: string) {
  await page.goto("/account");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  const form = page.getByRole("form", { name: "Create an account" });
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill(email);
  await form.getByLabel("Password", { exact: true }).fill(randomBytes(12).toString("base64url"));
  await form.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("link", { name: /\/account\/confirm#/ }).click();
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByText("Regular prices", { exact: true })).toBeVisible();
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test("a contractor asks for a trade account and sees their price once it is approved", async ({ page, browser }, testInfo) => {
  const name = `Contractor ${testInfo.project.name}`;
  await createAccount(page, name, `contractor-${testInfo.project.name}@example.test`);
  const form = page.getByRole("form", { name: "Ask for a trade account" });
  await form.getByLabel("Company name").fill("Valley Kitchens");
  await form.getByLabel("What you do").selectOption("Contractor");
  await form.getByLabel("Phone number").fill("760 555 0100");
  // The page title arrives a moment after the page is refreshed for the new account.
  await expect(page).toHaveTitle(/Your account/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await fits(page)).toBe(true);
  await form.getByRole("button", { name: "Ask for trade prices" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("We received it for Valley Kitchens.");
  await expect(page.getByText("Regular prices", { exact: true })).toBeVisible();
  const owner = await signInOwner(browser);
  await expect(owner.getByRole("tab", { name: /^Customers/ })).toContainText("waiting");
  await owner.getByRole("tab", { name: /^Customers/ }).click();
  const row = owner.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Asks for a trade account: Valley Kitchens · Contractor · 760 555 0100");
  await expect(row.getByRole("button", { name: /^Approve/ })).toBeDisabled();
  await row.getByLabel(`Discount for ${name}`).selectOption("custom");
  await row.getByLabel(`Custom percentage for ${name}`).fill("15");
  await row.getByRole("button", { name: /^Approve/ }).click();
  await expect(row).toContainText("Trade account: Valley Kitchens");
  await owner.context().close();
  await page.reload();
  await expect(page.getByText("15% off", { exact: true })).toBeVisible();
  await expect(page.getByText("Trade account for Valley Kitchens.")).toBeVisible();
  await expect(form).toHaveCount(0);
});

test("two customers on different discounts each see and send their own prices", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  const project = testInfo.project.name;
  const dealer = `Dealer ${project}`, special = `Special ${project}`;
  const other = await (await browser.newContext()).newPage();
  await createAccount(page, dealer, `dealer-${project}@example.test`);
  await createAccount(other, special, `special-${project}@example.test`);

  const owner = await signInOwner(browser);
  await owner.getByRole("tab", { name: /^Customers/ }).click();
  const add = owner.getByRole("form", { name: "New discount level" });
  await add.getByLabel("Level name").fill(`Level ${project}`);
  await add.getByLabel("Level discount percentage").fill("20");
  await add.getByRole("button", { name: "Add level" }).click();
  await expect(owner.getByRole("status")).toContainText("Discount level saved.");
  await owner.getByLabel(`Discount for ${dealer}`, { exact: true }).selectOption({ label: `Level ${project}, 20%` });
  await owner.getByRole("button", { name: `Save discount for ${dealer}` }).click();
  await expect(owner.getByRole("status")).toContainText("Customer discount saved.");
  await expect(owner.getByRole("form", { name: `Level Level ${project}` })).toContainText("1 customer");
  await owner.getByLabel(`Discount for ${special}`, { exact: true }).selectOption("custom");
  await owner.getByLabel(`Custom percentage for ${special}`).fill("33");
  await owner.getByRole("button", { name: `Save discount for ${special}` }).click();
  await expect(owner.getByLabel(`Custom percentage for ${special}`)).toHaveValue("33");

  await other.goto("/products/cabinets-white-shaker?size=hid-ws-spb9");
  await expect(other.getByRole("main")).toContainText("$225.54");
  await other.context().close();

  // The list, with the crossed-out price, then the size's own page.
  await page.goto("/collections/cabinets?width=9");
  const row = page.getByRole("article").filter({ hasText: "HID-WS-SPB9" });
  await expect(row).toContainText("$269.30");
  await expect(row.locator("s")).toContainText("$336.62");
  await expect(row).toContainText("You save $67.32 (20% off)");
  await expect(row).toContainText("Order only, usually 2 to 3 weeks");
  await row.getByRole("button", { name: /^Increase quantity/ }).click();
  await row.getByRole("button", { name: /^Add to cart: / }).click();
  const drawer = page.getByRole("dialog", { name: "Your cart" });
  await expect(drawer).toContainText("White Shaker Pull-Out Spice Base 9\" is in your cart.");
  await expect(drawer).toContainText("$538.60");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(row.getByRole("button", { name: /^Add to cart: / })).toBeFocused();
  await row.getByRole("heading").getByRole("link").click();
  await page.getByRole("button", { name: "Next image" }).click();
  await expect(page.getByRole("button", { name: /^View image 2/ })).toHaveAttribute("aria-pressed", "true");

  // A product without a price joins the same cart from its own page.
  await page.goto("/products/hardware-srz23-cabinet-handle");
  await expect(page.getByRole("main")).toContainText("Request price");
  await page.getByRole("radio", { name: "Black" }).check();
  await page.getByRole("spinbutton", { name: "Quantity of SRZ23 Cabinet Handle, black" }).fill("10");
  await page.getByRole("button", { name: "Add to cart: SRZ23 Cabinet Handle, black" }).click();
  await expect(drawer.getByRole("spinbutton", { name: "Quantity of SRZ23 Cabinet Handle, black" })).toHaveValue("10");
  await drawer.getByRole("button", { name: "Increase quantity of White Shaker Pull-Out Spice Base 9\"" }).click();
  await expect(drawer).toContainText("$807.90");
  expect(await fits(page)).toBe(true);
  await drawer.getByRole("link", { name: "Review and request a quote" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(drawer).toBeHidden();

  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary).toContainText("$1,009.86");
  await expect(summary).toContainText(`Level ${project} discount (20%)`);
  await expect(summary).toContainText("$807.90");
  await expect(summary).toContainText("1 product has no price yet");
  await page.reload();
  await expect(summary).toContainText("$807.90");
  expect(await fits(page)).toBe(true);

  const form = page.getByRole("form", { name: "Request a quote" });
  await expect(form.getByLabel("Your name")).toHaveValue(dealer);
  await expect(form.getByLabel("Email address")).toHaveValue(`dealer-${project}@example.test`);
  await form.getByLabel(/^Delivery address/).fill("El Centro 92243");
  await form.getByLabel(/^Notes/).fill("Please call before delivery.");
  await form.getByRole("checkbox", { name: /I agree/ }).check();
  await form.getByRole("button", { name: "Check my order" }).click();
  const check = page.getByRole("dialog", { name: "Check your order" });
  for (const text of ["White Shaker Pull-Out Spice Base 9\"", "HID-WS-SPB9", "$807.90", "El Centro 92243", "Please call before delivery."]) await expect(check).toContainText(text);
  await check.getByRole("button", { name: "Send quote request" }).click();
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeVisible();
  const reference = (await page.getByText(/^HID-\d{8}-[A-F0-9]{8}$/).textContent())!;
  await expect(page.getByRole("link", { name: "My cart 0 items" })).toBeVisible();

  await owner.getByRole("tab", { name: /^Inquiries/ }).click();
  await owner.getByLabel("Search inquiries").fill(reference);
  await owner.getByRole("button").filter({ hasText: reference }).click();
  const order = owner.getByRole("region", { name: "Quote request" });
  for (const text of ["White Shaker Pull-Out Spice Base 9\"", "HID-WS-SPB9", "$336.62", "$269.30", "$807.90", "Needs a price", "discount 20%", "El Centro 92243"]) await expect(order).toContainText(text);
  await expect(owner.getByText("Please call before delivery.")).toBeVisible();

  // Signing out goes back to regular prices.
  await page.goto("/account");
  await expect(page.getByText("20% off", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();
  await page.goto("/products/cabinets-white-shaker?size=hid-ws-spb9");
  await expect(page.getByRole("main")).toContainText("$336.62");
  await expect(page.getByRole("main")).not.toContainText("You save");
  await owner.context().close();
});

test("the cart can be opened, changed and emptied from any page", async ({ page }) => {
  await page.goto("/collections/flooring");
  const add = page.getByRole("button", { name: "Add to cart: A001+ Luxury Vinyl Plank" });
  await add.click();
  const drawer = page.getByRole("dialog", { name: "Your cart" });
  await expect(drawer).toContainText("To be quoted");
  await drawer.getByRole("button", { name: "Keep shopping" }).click();
  await add.click();
  await expect(drawer.getByRole("spinbutton")).toHaveValue("2");
  await page.goto("/about");
  await page.getByRole("button", { name: "My cart 2 items" }).click();
  await drawer.getByRole("button", { name: "Remove A001+ Luxury Vinyl Plank from cart" }).click();
  await expect(drawer).toContainText("Your cart is empty.");
  await drawer.getByRole("button", { name: "Close cart" }).click();
  await expect(page.getByRole("button", { name: "My cart 0 items" })).toBeFocused();
});

test("sizes can be found by width, height and depth, then chosen on the product page", async ({ page, isMobile }) => {
  await page.goto("/collections/cabinets");
  const main = page.getByRole("main");
  if (isMobile) await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("group", { name: "Width" }).getByLabel('30"').check();
  // Three sizes of one cabinet are not three products.
  await expect(page.getByText("3 sizes in 1 product")).toBeVisible();
  if (isMobile) await expect(page.getByRole("button", { name: "Show 3 sizes", exact: true })).toBeVisible();
  // Height is asked for least, so it starts closed.
  await page.locator("summary", { hasText: "Height" }).click();
  await page.getByRole("group", { name: "Height" }).getByLabel('15"', { exact: true }).check();
  await expect(page.getByText("1 product found")).toBeVisible();
  await expect(page).toHaveURL(/width=30&height=15/);
  if (isMobile) await page.getByRole("button", { name: "Show 1 product", exact: true }).click();
  await page.getByRole("button", { name: 'Remove filter Height 15"' }).click();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("22 products found")).toBeVisible();
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page).toHaveURL(/view=grid/);

  await page.getByRole("link", { name: "Choose a size of White Shaker" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("White Shaker");
  const box = page.getByRole("complementary", { name: "Buy" });
  await expect(box).toContainText("$129.00");
  await box.getByRole("button", { name: "Choose a size" }).click();
  await page.getByRole("button", { name: "Tall", exact: true }).click();
  await page.getByRole("group", { name: "Height" }).getByRole("radio", { name: '84"' }).check();
  await expect(box).toContainText("$649.00");
  await expect(box).toContainText("Order only, usually 2 to 3 weeks");
  await expect(main).toContainText("HID-WS-PT1884");
  await expect(page).toHaveURL(/size=hid-ws-pt1884/);
  await page.reload();
  await expect(box).toContainText("$649.00");
  await main.getByRole("link", { name: "Black Shaker", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Black Shaker");
  await expect(box).toContainText("Request price");
  expect(await fits(page)).toBe(true);
});

test("a size is chosen like a color and stays with the product up to the cart", async ({ page }) => {
  await page.goto("/products/cabinets-white-shaker");
  const box = page.getByRole("complementary", { name: "Buy" });
  const widths = page.getByRole("group", { name: "Width" });
  await widths.getByRole("radio", { name: '36"' }).check();
  await expect(box).toContainText("$369.00");
  await expect(box).toContainText("This size, price and stock status are samples");
  await expect(page.getByRole("main")).toContainText("HID-WS-B36");
  await widths.getByRole("radio", { name: '12"' }).check();
  await expect(box).toContainText("$189.00");
  await page.getByRole("group", { name: "Width" }).getByRole("radio", { name: '15"' }).check();
  await page.getByRole("group", { name: "Kind" }).getByRole("radio", { name: "Drawer Base Cabinet" }).check();
  await expect(box).toContainText("$319.00");
  await box.getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText('White Shaker Drawer Base Cabinet 15"');
  await expect(page.getByRole("dialog")).toContainText('Size: 15"W x 24"D x 34-1/2"H');
  expect(await fits(page)).toBe(true);
});

test("no product asks the customer to type a size", async ({ page }) => {
  await page.goto("/products/cabinets-gray-shaker");
  const box = page.getByRole("complementary", { name: "Buy" });
  await expect(page.getByRole("textbox", { name: /^(Width|Height|Depth|Length)$/ })).toHaveCount(0);
  await expect(page.getByText("Not sure, help me choose")).toHaveCount(0);
  // A product with no known size shows no size section and goes straight into the cart.
  await expect(page.getByRole("group", { name: "Size" })).toHaveCount(0);
  await box.getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Gray Shaker");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map(({ id }) => id)).toEqual([]);
  expect(await fits(page)).toBe(true);
});

test("a product the store stops selling leaves the cart with a message", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hidepot-cart-v2", JSON.stringify({ "gone-product": 1, "hid-ws-b12": 2 })));
  await page.goto("/cart");
  await expect(page.getByText("A product is no longer available and was taken out of your cart.")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Order summary" })).toContainText("$378.00");
});

test("the owner's spreadsheet upload changes the shop, and a mistake is explained", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "One shared price list, so only one device changes it");
  const owner = await signInOwner(browser);
  await owner.getByRole("tab", { name: "Price list" }).click();
  const waiting = owner.waitForEvent("download");
  await owner.getByRole("link", { name: "Download the price list" }).click();
  const original = readFileSync(await (await waiting).path(), "utf8");
  const upload = async (csv: string) => {
    await owner.getByLabel("New price list (CSV)").setInputFiles({ name: "price-list.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await owner.getByRole("button", { name: "See what will change" }).click();
  };
  const confirm = () => owner.getByRole("button", { name: "Make these changes" }).click();
  const row = "hardware-srz24-cabinet-handle,SRZ24,,,,,,,,,";
  expect(original).toContain(row);
  await upload(original.replace(row, `${row}cheap`));
  await expect(owner.getByRole("alert").filter({ hasText: "Nothing was changed. Row" })).toBeVisible();
  await upload(original.replace(`${row},,,`, `${row}12.50,in stock,,`));
  const changes = owner.getByRole("region", { name: "What will change" });
  await expect(changes).toContainText("SRZ24 Cabinet Handle: price: empty to $12.50, stock: empty to In stock");
  await confirm();
  await expect(owner.getByRole("status")).toContainText("Price list saved");
  await page.goto("/products/hardware-srz24-cabinet-handle");
  await expect(page.getByRole("main")).toContainText("$12.50");
  await expect(page.getByRole("main")).toContainText("In stock");
  await owner.getByRole("button", { name: /^Go back to:/ }).first().click();
  await expect(owner.getByText(/^\d+ have no price|have no price/)).toContainText("129 have no price");
  await page.reload();
  await expect(page.getByRole("main")).toContainText("Request price");
  await owner.context().close();
});

test("the owner edits one product, with a photo, and sizes can stay hidden", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "One shared price list, so only one device changes it");
  const owner = await signInOwner(browser);
  const open = async () => {
    await owner.getByRole("tab", { name: /^Products/ }).click();
    await owner.getByRole("button", { name: "Edit White Shaker", exact: true }).click();
    return owner.getByRole("form", { name: "Edit White Shaker" });
  };
  const save = async () => {
    await owner.getByRole("button", { name: "Save product" }).click();
    await expect(owner.getByRole("status")).toContainText("is saved");
  };
  let form = await open();
  await form.getByLabel("Description").fill("White doors with a simple frame.");
  await form.getByLabel("Add a photo").setInputFiles("app/icon.png");
  await form.getByRole("button", { name: "Make main" }).click();
  await form.getByLabel('Price of Base Cabinet 12"', { exact: true }).fill("195");
  await form.getByLabel('Sold: Base Cabinet 36"', { exact: true }).uncheck();
  const results = await new AxeBuilder({ page: owner }).include("form").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) }))).toEqual([]);
  await save();
  const main = page.getByRole("main");
  await page.goto("/products/cabinets-white-shaker?size=hid-ws-b12");
  await expect(main).toContainText("White doors with a simple frame.");
  await expect(main).toContainText("$195.00");
  await expect(page.getByRole("group", { name: "Width" }).getByRole("radio", { name: '36"' })).toHaveCount(0);
  await page.getByRole("button", { name: "View image 2 of White Shaker" }).click();
  const photo = page.locator('.product-main-image img[src^="/photos/"]');
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((image: HTMLImageElement) => image.complete || new Promise((done) => image.addEventListener("load", () => done(true))))).toBe(true);
  expect(await photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(10);

  await owner.getByRole("tab", { name: "Price list" }).click();
  await owner.getByRole("button", { name: "Show them in this preview", exact: true }).click();
  await expect(owner.getByRole("status")).toContainText("hidden sizes too");
  await page.reload();
  await expect(page.getByRole("group", { name: "Width" }).getByRole("radio", { name: '36"' })).toHaveCount(1);
  await expect(main).toContainText("customers cannot see these sizes");
  await owner.getByRole("button", { name: "Stop showing them in this preview" }).click();
  await expect(owner.getByRole("status")).toContainText("only what customers will see");
  await owner.getByRole("button", { name: /^Go back to:/ }).first().click();
  await expect(owner.getByRole("status")).toContainText("saved copy is back");
  form = await open();
  await form.getByRole("button", { name: "Use the original name, text and photos" }).click();
  await save();
  await page.reload();
  await expect(main).toContainText("$189.00");
  await expect(main).not.toContainText("White doors with a simple frame.");
  await owner.context().close();
});

for (const route of ["/", "/products/flooring-a001-luxury-vinyl-plank"]) test(`open cart accessibility on ${route}`, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hidepot-cart-v2", JSON.stringify({ "hid-ws-b12": 2, "flooring-a001-luxury-vinyl-plank": 1 })));
  await page.goto(route);
  await page.getByRole("button", { name: "My cart 3 items" }).click();
  await expect(page.getByRole("dialog")).toContainText("$378.00");
  await page.waitForTimeout(400);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) }))).toEqual([]);
});

for (const route of ["/collections/cabinets?type=Base", "/products/cabinets-white-shaker?size=hid-ws-b36", "/cart", "/account", "/products/cabinets-white-shaker", "/products?view=grid"]) {
  test(`shop accessibility on ${route}`, async ({ page }) => {
    if (route === "/cart") await page.addInitScript(() => localStorage.setItem("hidepot-cart-v2", JSON.stringify({ "hid-ws-b12": 2 })));
    await page.goto(route);
    if (route === "/cart") await expect(page.getByRole("form", { name: "Request a quote" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) }))).toEqual([]);
  });
}
});
