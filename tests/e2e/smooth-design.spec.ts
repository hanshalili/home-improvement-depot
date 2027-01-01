import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.skip(process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes", "The shop is off in this run.");
const FLOOR = "/products/flooring-a001-luxury-vinyl-plank", SINK = "/products/fixtures-f-sm502-16g", HANDLE = "/products/hardware-srz23-cabinet-handle";
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const noViolations = async (page: Page, part?: string) => {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  const check = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]);
  expect((await (part ? check.include(part) : check).analyze()).violations).toEqual([]);
};
async function add(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog", { name: "Your cart" }).getByRole("spinbutton").first()).toBeVisible();
}

test("on a phone the filters come up as a sheet that a finger can pull down", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Computers show the filters beside the products.");
  await page.goto("/collections/cabinets");
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(sheet).toBeVisible();
  // No button looks picked before anything was pressed.
  expect(await sheet.evaluate((element) => element === document.activeElement)).toBe(true);
  await sheet.getByRole("group", { name: "Color" }).getByRole("checkbox", { name: /^Gray/ }).check();
  await noViolations(page, "dialog[open]");
  await sheet.getByRole("button", { name: "Show 5 products" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("5 products found")).toBeInViewport();

  const pull = async (distance: number) => {
    const { x, y } = (await sheet.boundingBox())!;
    await page.mouse.move(x + 40, y + 12);
    await page.mouse.down();
    for (let step = 1; step <= 6; step++) { await page.mouse.move(x + 40, y + 12 + distance * step / 6); await page.waitForTimeout(60); }
    await page.mouse.up();
  };
  const again = page.getByRole("button", { name: "Filters (1)" });
  await again.click();
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400);
  await pull(50);
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();
  await pull(400);
  await expect(sheet).toHaveCount(0);
  await expect(again).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.classList.contains("cart-open"))).toBe(false);
});

test("list or grid is remembered from one collection to the next", async ({ page }) => {
  await page.goto("/collections/cabinets");
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page).toHaveURL(/view=grid/);
  await page.goto("/collections/flooring");
  await expect(page.getByRole("button", { name: "Grid", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.goto("/collections/hardware");
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("a product taken out of the cart by accident comes back with one press", async ({ page }) => {
  await add(page, FLOOR);
  await add(page, SINK);
  const drawer = page.getByRole("dialog", { name: "Your cart" });
  // What was just added comes first, right under the words that say so.
  await expect(drawer.getByRole("listitem").first()).toContainText("Stainless steel sink");
  await page.goto("/cart");
  const main = page.getByRole("main"), name = "A001+ Luxury Vinyl Plank";
  await expect(main.getByRole("spinbutton")).toHaveCount(2);
  const quantity = main.getByRole("spinbutton", { name: `Quantity of ${name}` });
  await quantity.fill("7");
  await main.getByRole("button", { name: `Remove ${name} from cart` }).click();
  await expect(main).toContainText(`${name} was removed.`);
  const undo = main.getByRole("button", { name: "Undo" });
  await expect(undo).toBeFocused();
  await expect(main.getByRole("spinbutton")).toHaveCount(1);
  await noViolations(page, "main");
  await undo.click();
  await expect(quantity).toHaveValue("7");
  await expect(main.getByRole("button", { name: `Remove ${name} from cart` })).toBeFocused();
  // It is back in its own place, above the sink.
  await expect(main.getByRole("listitem").filter({ has: page.getByRole("spinbutton") }).first()).toContainText(name);
  // The last product can come back too.
  await page.goto(HANDLE);
  await page.getByRole("button", { name: "My cart 8 items" }).click();
  await drawer.getByRole("button", { name: /^Remove Stainless steel sink/ }).click();
  await drawer.getByRole("button", { name: `Remove ${name} from cart` }).click();
  await expect(drawer).toContainText("Your cart is empty.");
  await drawer.getByRole("button", { name: "Undo" }).click();
  await expect(drawer.getByRole("spinbutton")).toHaveValue("7");
  await expect(drawer).not.toContainText("Your cart is empty.");
  expect(await fits(page)).toBe(true);
});

test("the home page lays any floor in a room", async ({ page }) => {
  await page.goto("/");
  const picker = page.getByRole("region", { name: "See it in a room." });
  await picker.scrollIntoViewIfNeeded();
  await expect(picker.getByRole("radio")).toHaveCount(17);
  // On a phone or an upright tablet the room reaches both sides of the screen, however short the screen is.
  const size = page.viewportSize()!;
  for (const [width, height] of [[390, 664], [768, 954], [820, 1106]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => picker.locator(":scope > div").first().evaluate((room) => Math.round(room.getBoundingClientRect().width) - document.documentElement.clientWidth)).toBe(0);
  }
  await page.setViewportSize(size);
  await picker.getByRole("radio", { name: /^K005/ }).check({ force: true });
  const room = picker.getByRole("img", { name: /^K005 .* in a room$/ });
  // Pressed without pointing at it first, as on a phone.
  await expect(room).toBeVisible();
  await expect(room).toHaveJSProperty("complete", true);
  await noViolations(page, "section[aria-labelledby=see-in-room]");
  await picker.getByRole("link", { name: /^View this floor: K005/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("K005");
  // Back brings the same floor.
  await page.goBack();
  await expect(picker.getByRole("radio", { name: /^K005/ })).toBeChecked();
});

test("every floor in the rack is the same length, and a check marks the chosen one", async ({ page, isMobile }) => {
  await page.goto("/");
  const picker = page.getByRole("region", { name: "See it in a room." }), floors = picker.getByRole("radio");
  const marked = picker.locator("label").filter({ has: page.locator("svg") }).getByRole("radio");
  // Where the planks begin and end, once nothing moves any more. One answer means one length.
  const ends = async () => {
    await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
    return floors.evaluateAll((all) => [...new Set(all.map((radio) => radio.parentElement!.getBoundingClientRect()).map(({ top, bottom }) => `${Math.round(top)} to ${Math.round(bottom)}`))]);
  };
  await floors.first().scrollIntoViewIfNeeded();
  await expect(floors).toHaveCount(17);
  expect(await ends()).toHaveLength(1);
  await expect(marked).toHaveCount(1);
  await expect(marked).toBeChecked();
  // Pointed at, chosen, and reached with the keyboard.
  if (!isMobile) {
    await floors.nth(9).hover({ force: true });
    expect(await ends()).toHaveLength(1);
  }
  await floors.nth(9).check({ force: true });
  expect(await ends()).toHaveLength(1);
  await page.keyboard.press("ArrowRight");
  await expect(floors.nth(10)).toBeChecked();
  expect(await ends()).toHaveLength(1);
  await expect(marked).toHaveCount(1);
  await expect(marked).toBeChecked();
});

test("a collection opens with its photo and leads on to the others", async ({ page }) => {
  await page.goto("/collections/countertops");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Countertops");
  const others = page.getByRole("navigation", { name: "Other collections" });
  await expect(others.getByRole("link")).toHaveText(["Cabinets", "Flooring", "Handles & Hardware", "Fixtures", "Outdoor Living"]);
  await others.getByRole("link", { name: "Fixtures" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fixtures");
  expect(await fits(page)).toBe(true);
});

test("on a phone the button to buy stays in reach", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Computers show the box to buy from beside the photo.");
  await page.goto(SINK);
  const real = page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / });
  const bar = page.locator("[class*=buyBar]");
  await expect(bar).toHaveAttribute("data-shown", "true");
  await bar.locator("button").click();
  await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("Stainless steel sink");
  await page.keyboard.press("Escape");
  await real.scrollIntoViewIfNeeded();
  await expect(bar).toHaveAttribute("data-shown", "false");
});

test("nothing moves for people who ask for less motion", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await add(page, SINK);
  const moving = () => page.evaluate(() => document.getAnimations().filter((animation) => Number(animation.effect?.getComputedTiming().duration ?? 0) > 1).length);
  expect(await moving()).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Your cart" })).toBeHidden();
  await page.goto("/collections/flooring");
  if (isMobile) {
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    expect(await moving()).toBe(0);
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  expect(await moving()).toBe(0);
});

test("a page is fetched while the mouse rests on its link, and only once", async ({ page, isMobile }) => {
  test.skip(isMobile, "A finger gives no warning before it presses.");
  await page.goto("/collections/flooring");
  const asked: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/products/flooring-a003") && !request.headers()["next-router-prefetch"]) asked.push(request.url()); });
  const link = page.getByRole("main").getByRole("article").nth(2).getByRole("heading").getByRole("link");
  await link.hover();
  await expect.poll(() => asked.length).toBe(1);
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("A003+");
  expect(asked).toHaveLength(1);
});

/** Holds back one answer of the server until it is let through. */
async function hold(page: Page, path: string) {
  let letGo = () => {};
  const wait = new Promise<void>((done) => { letGo = done; });
  await page.route(path, async (route) => { await wait; await route.continue().catch(() => {}); });
  return () => { letGo(); };
}
const inCart = (items: Record<string, number>) => [(cart: Record<string, number>) => localStorage.setItem("hidepot-cart-v2", JSON.stringify(cart)), items] as const;
const TWO = { "flooring-a001-luxury-vinyl-plank": 2, "flooring-c001-luxury-vinyl-plank": 1 };

test("the cart page says the right thing before its code has arrived", async ({ page }) => {
  await page.route("**/_next/static/**/*.js", () => { /* The code never comes. */ });
  const empty = page.getByRole("heading", { name: "Your cart is empty." }), places = page.locator("main li[data-row]");
  await page.goto("/cart", { waitUntil: "commit" });
  await expect(empty).toBeVisible();
  await expect(places.first()).toBeHidden();
  await page.evaluate(...inCart(TWO));
  await page.goto("/cart", { waitUntil: "commit" });
  await expect(places.nth(1)).toBeVisible();
  await expect(places.nth(2)).toBeHidden();
  await expect(empty).toBeHidden();
});

test("nothing jumps when the products of a cart arrive", async ({ page }) => {
  await page.addInitScript(...inCart(TWO));
  const arrive = await hold(page, "**/api/cart");
  await page.goto("/cart");
  const summary = page.getByRole("complementary", { name: "Order summary" }), row = page.locator("main li[data-row]").nth(1);
  await expect(row).toBeVisible();
  // While a price is on its way, no subtotal is guessed.
  await expect(summary).not.toContainText("To be quoted");
  const places = async () => Promise.all([summary, row].map(async (part) => (await part.boundingBox())!));
  const [summaryBefore, rowBefore] = await places();
  arrive();
  await expect(page.getByRole("main").getByLabel(/^Quantity of A001\+/)).toHaveValue("2");
  await expect(page.getByRole("form", { name: "Request a quote" })).toBeVisible();
  const [summaryAfter, rowAfter] = await places();
  expect(summaryAfter.x).toBe(summaryBefore.x);
  expect(Math.abs(summaryAfter.y - summaryBefore.y)).toBeLessThan(8);
  expect(Math.abs(rowAfter.y - rowBefore.y)).toBeLessThan(8);
});

test("a cart opened again is there at once, while its prices are asked for again", async ({ page }) => {
  await page.addInitScript(...inCart(TWO));
  await page.goto("/collections/flooring");
  const open = page.getByRole("button", { name: "My cart 3 items" }), cart = page.getByRole("dialog", { name: "Your cart" });
  await open.click();
  await expect(cart.getByLabel(/^Quantity of A001\+/)).toHaveValue("2");
  await page.keyboard.press("Escape");
  await expect(cart).toBeHidden();
  const arrive = await hold(page, "**/api/cart");
  const asked = page.waitForRequest("**/api/cart");
  await open.click();
  await expect(cart.getByLabel(/^Quantity of A001\+/)).toHaveValue("2");
  await asked;
  // The way on does not wait either.
  await cart.getByRole("link", { name: "Review and request a quote" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("main").getByLabel(/^Quantity of A001\+/)).toHaveValue("2");
  arrive();
  await expect(page.getByRole("button", { name: "Check my order" })).toBeEnabled();
});

test("what a customer typed is still there when the store changed something in the cart", async ({ page }) => {
  await page.addInitScript(...inCart(TWO));
  await page.goto("/cart");
  const form = page.getByRole("form", { name: "Request a quote" }), check = page.getByRole("dialog", { name: "Check your order" });
  await form.getByLabel("Your name").fill("Sample Customer");
  await form.getByLabel("Email address").fill("sample@example.test");
  await form.getByText("Pick up at the showroom").click();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Check my order" }).click();
  await page.route("**/api/quotes", (route) => route.fulfill({ status: 409, json: { error: "A product in your cart is no longer available. Your cart has been updated, so please check it and send again." } }));
  await check.getByRole("button", { name: "Send quote request" }).click();
  await expect(form.getByRole("alert")).toContainText("is no longer available");
  await expect(form.getByLabel("Your name")).toHaveValue("Sample Customer");
  await expect(form.getByRole("button", { name: "Check my order" })).toBeEnabled();
});

test("the header stays put when the number appears on the cart, and the footer closes a tall window", async ({ page, isMobile }) => {
  await page.goto("/orders");
  const links = page.locator(".header-links"), before = (await links.boundingBox())!;
  await page.evaluate(...inCart(TWO));
  await page.reload();
  await expect(page.locator(".header-count")).toHaveText("3");
  expect((await links.boundingBox())!).toEqual(before);
  if (isMobile) return;
  await page.setViewportSize({ width: 1400, height: 1700 });
  await page.goto("/search?q=zzzz");
  await expect.poll(async () => { const { y, height } = (await page.locator(".site-footer").boundingBox())!; return Math.round(y + height); }).toBe(1700);
});
