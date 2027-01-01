import { test, expect } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Catalog } from "../../lib/types";

function catalog(): Catalog {
  return JSON.parse(readFileSync(join(process.cwd(), "data/catalog.json"), "utf8")) as Catalog;
}

test("home is readable, loads local photos, and fits the viewport", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Home Improvement Depot home" })).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  const images = page.locator("main img");
  expect(await images.count()).toBeGreaterThan(0);
  await expect.poll(() => images.first().evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
  // The README pictures show the public site, so only a run without the test shop updates them.
  if (process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes") await page.screenshot({ path: `docs/previews/home-${test.info().project.name}.png` });
});

test("catalog search, collection filters, and empty-state reset work", async ({ page }) => {
  const product = catalog().products[0];
  // The only search box is the one in the header. A list can still be opened with words in its address.
  await page.goto(`/products?q=${encodeURIComponent(product.name)}`);
  await expect(page.getByRole("searchbox", { name: "Search products" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: `View ${product.name}`, exact: true })).toBeVisible();
  await page.goto("/products?q=no-such-material-in-the-catalog");
  await expect(page.getByRole("heading", { name: "Nothing matches yet." })).toBeVisible();
  await page.getByRole("button", { name: "Show all products", exact: true }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByRole("link", { name: `View ${product.name}`, exact: true })).toBeVisible();
});

test("mobile navigation opens, supports Escape, and navigates", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Mobile navigation behavior");
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open navigation menu" });
  await trigger.click();
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Cabinets", exact: true }).click();
  await expect(page).toHaveURL(/\/collections\/cabinets$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("the header links go straight to each page, and the page has the filters", async ({ page, isMobile }) => {
  test.skip(isMobile, "The product row is replaced by the phone menu");
  await page.goto("/");
  const row = page.getByRole("navigation", { name: "Main navigation" });
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(row.getByRole("link")).toHaveCount(7);
  await row.getByRole("link", { name: "Cabinets", exact: true }).click();
  await expect(page).toHaveURL(/\/collections\/cabinets$/);
  const filters = page.getByRole("main");
  await expect(filters.getByText("Category", { exact: true })).toHaveCount(0);
  await filters.getByRole("group", { name: "Style" }).getByRole("checkbox", { name: /^Slim Shaker/ }).check();
  await expect(page).toHaveURL(/style=Slim\+Shaker/);
  await expect(page.getByText("7 products found")).toBeVisible();
  await row.getByRole("link", { name: "Showroom" }).click();
  await expect(page).toHaveURL(/\/contact$/);
});

test("every collection can be filtered by color, and sinks by size", async ({ page, isMobile }) => {
  for (const { slug } of catalog().categories) {
    await page.goto(`/collections/${slug}`);
    if (isMobile) await page.getByRole("button", { name: "Filters", exact: true }).click();
    await expect(page.getByRole("group", { name: "Color" })).toBeVisible();
  }
  await page.goto("/collections/fixtures?color=Stainless+steel&width=36");
  await expect(page.getByText("1 product found")).toBeVisible();
  // Sinks have plain names, and the model number is shown with them.
  await expect(page.getByRole("link", { name: 'View Stainless steel sink, 35-7/8" wide', exact: true })).toBeVisible();
  await expect(page.getByText("F-SAP3522S-RD").first()).toBeVisible();
});

test("a handle sold in several colors asks for one and keeps it in the cart", async ({ page }) => {
  await page.goto("/products/hardware-srz23-cabinet-handle");
  const box = page.getByRole("complementary", { name: "Buy" });
  await expect(box.getByRole("button", { name: "Choose a color" })).toBeVisible();
  await page.getByRole("group", { name: "Color" }).getByRole("radio", { name: "Gold" }).check();
  await box.getByRole("button", { name: /^Add to cart: / }).click();
  const drawer = page.getByRole("dialog", { name: "Your cart" });
  await expect(drawer.getByRole("link", { name: "SRZ23 Cabinet Handle, gold" }).first()).toBeVisible();
  await page.goto("/products/hardware-srz23-cabinet-handle?size=hardware-srz23-cabinet-handle~cgold");
  await expect(page.getByRole("radio", { name: "Gold" })).toBeChecked();
});

test("every header and home page link leads to a working page", async ({ page, request }) => {
  await page.goto("/");
  const links = await page.locator("header a, main a, footer a").evaluateAll((items) => [...new Set(items.map((item) => item.getAttribute("href")!))]);
  expect(links.length).toBeGreaterThan(15);
  for (const link of links.filter((href) => href.startsWith("/"))) expect((await request.get(link)).status(), link).toBe(200);
});

test("a real product can be selected and selection survives reload", async ({ page }) => {
  test.skip(process.env.SHOP_PREVIEW === "true" || process.env.SHOP_MODE === "quotes", "The cart replaces the saved list while the shop is on.");
  const product = catalog().products[0];
  await page.goto(`/products/${product.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(product.name);
  await page.getByRole("button", { name: `Add ${product.name} to quote selection`, exact: true }).click();
  await expect(page.getByRole("button", { name: `Remove ${product.name} from quote selection`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: `Remove ${product.name} from quote selection`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/quote");
  await expect(page.getByRole("main").getByText(product.name, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("every imported product and collection has a working public page and local photo", async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Route coverage is device independent");
  test.setTimeout(180000);
  const content = catalog();
  expect(content.products.length).toBeGreaterThan(100);
  const seen = new Set<string>(), titles = new Map<string, string[]>();
  for (const product of content.products) {
    expect(seen.has(product.slug), `Duplicate product slug: ${product.slug}`).toBe(false);
    seen.add(product.slug);
    expect(product.images.length, `Missing image: ${product.name}`).toBeGreaterThan(0);
    for (const image of product.images) expect(existsSync(join(process.cwd(), "public", image)), `Missing file: ${image}`).toBe(true);
    const response = await request.get(`/products/${product.slug}`);
    expect(response.status(), product.slug).toBe(200);
    const escapedName = product.name.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" })[character]!);
    const html = await response.text(), title = /<title>([^<]*)</.exec(html)![1];
    expect(html).toContain(escapedName);
    titles.set(title, [...titles.get(title) ?? [], product.slug]);
  }
  // Eleven nickel faucets have one plain name, so their tabs and Google also say the model.
  expect([...titles].filter(([, pages]) => pages.length > 1)).toEqual([]);
  for (const category of content.categories) {
    const response = await request.get(`/collections/${category.slug}`);
    expect(response.status(), category.slug).toBe(200);
  }
});

test("unknown products return 404 and security headers are applied", async ({ request }) => {
  const response = await request.get("/products/this-product-does-not-exist");
  expect(response.status()).toBe(404);
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-/);
});

test("listing filters stay in the address and survive Back", async ({ page, isMobile }) => {
  await page.goto("/collections/cabinets");
  if (isMobile) await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("group", { name: "Color" }).getByRole("checkbox", { name: /^Gray/ }).check();
  await expect(page.getByText("5 products found")).toBeVisible();
  await expect(page).toHaveURL(/color=Gray/);
  if (isMobile) await page.getByRole("button", { name: "Show 5 products" }).click();
  await page.getByRole("link", { name: "View Gray Shaker", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gray Shaker");
  await page.goBack();
  await expect(page.getByRole("button", { name: "Remove filter Gray" })).toBeVisible();
  await expect(page.getByText("5 products found")).toBeVisible();
});

test("long lists load in steps", async ({ page }) => {
  await page.goto("/products");
  await expect(page.getByRole("main").getByRole("article")).toHaveCount(24);
  await page.getByRole("button", { name: "Show more" }).click();
  await expect(page.getByRole("main").getByRole("article")).toHaveCount(48);
});

test("the header search finishes the words, with photos, and opens a simple page of results", async ({ page }) => {
  await page.goto("/about");
  const box = page.getByRole("searchbox", { name: "Search all products" });
  await box.fill("cabin");
  const list = page.getByRole("list", { name: "Suggestions" });
  await expect(list.getByRole("link")).toHaveCount(10);
  await expect(list.getByRole("link").first()).toHaveText("cabinets");
  await expect(list.getByRole("link", { name: "cabinet handles" }).locator("b").first()).toHaveText("et");
  await box.press("ArrowDown");
  await expect(list.getByRole("link").first()).toBeFocused();
  await list.getByRole("link", { name: "cabinets in white" }).click();
  await expect(page.getByText("4 products", { exact: true })).toBeVisible();
  await page.goto("/about");
  await box.fill("black faucet");
  await expect(list).toBeVisible();
  // The window hangs from the box, and no menu word shows half behind it.
  const { attached, cut } = await page.evaluate(() => {
    const box = document.querySelector(".header-search")!.getBoundingClientRect(), panel = document.querySelector(".search-panel")!.getBoundingClientRect();
    const words = [...document.querySelectorAll<HTMLElement>(".product-nav a")].filter((word) => word.checkVisibility({ visibilityProperty: true }));
    return { attached: Math.abs(panel.top - box.bottom) <= 2 && Math.abs(panel.width - box.width) <= 2, cut: words.filter((word) => { const { left, right, top } = word.getBoundingClientRect(); return top < panel.bottom && left < panel.right && right > panel.left; }).length };
  });
  expect(attached).toBe(true);
  expect(cut).toBe(0);
  await expect(page.locator(".search-shade")).toBeVisible();
  await box.press("Escape");
  await expect(list).toBeHidden();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=black%20faucet$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Results for “black faucet”");
  await expect(list).toBeHidden();
  await expect(box).toHaveValue("black faucet");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await box.fill("walnut");
  await list.getByRole("link", { name: /Midnight Walnut/ }).click();
  await expect(page).toHaveURL(/\/products\/cabinets-midnight-walnut$/);
  await expect(box).toHaveValue("");
  await box.fill("zzzz");
  await expect(page.getByText("Nothing found. Try another word.")).toBeVisible();
  await box.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing found for “zzzz”");
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(7);
});

test("the header is clear over the first photo and fills in while scrolling", async ({ page }) => {
  const fill = () => page.locator(".site-header").evaluate((header) => Number(getComputedStyle(header).getPropertyValue("--solid")));
  await page.goto("/");
  expect(await fill()).toBe(0);
  const logo = page.getByRole("link", { name: "Home Improvement Depot home" }).locator("img");
  const words = page.locator(".brand-words");
  await expect(logo).toHaveCount(1);
  await expect(logo).toHaveCSS("filter", "none");
  // The name is white over the photo and turns green with the header.
  await expect(words).toHaveCSS("background-color", /^(rgb\(255, 255, 255\)|color\(srgb 1 1 1\))$/);
  await page.evaluate(() => window.scrollTo({ top: 55, behavior: "instant" }));
  await expect.poll(fill).toBeCloseTo(0.5, 1);
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  await expect.poll(fill).toBe(1);
  await expect(words).toHaveCSS("background-color", /^(rgb\(32, 54, 33\)|color\(srgb 0\.125\d* 0\.211\d* 0\.129\d*\))$/);
  await page.goto("/products");
  expect(await fill()).toBe(1);
});

test("photos are served as small resized copies", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator(".photo-panel img").first();
  await expect.poll(() => hero.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/\/media\/w\/\d+\/.+\.webp$/);
  const response = await page.request.get(await hero.evaluate((image: HTMLImageElement) => image.currentSrc));
  expect(response.headers()["content-type"]).toBe("image/webp");
  expect((await response.body()).length).toBeLessThan(400_000);
});

test("an older saved selection keeps its products and gains quantities", async ({ page }) => {
  test.skip(process.env.SHOP_PREVIEW === "true" || process.env.SHOP_MODE === "quotes", "The cart replaces the saved list while the shop is on.");
  const product = catalog().products[0];
  await page.addInitScript((id) => { if (!localStorage.getItem("hidepot-quote-v2")) localStorage.setItem("hidepot-quote-v1", JSON.stringify([id])); }, product.id);
  await page.goto("/quote");
  const quantity = page.getByRole("spinbutton", { name: `Quantity of ${product.name}` });
  await expect(quantity).toHaveValue("1");
  await page.getByRole("button", { name: `Increase quantity of ${product.name}` }).click();
  await quantity.fill("12");
  await page.reload();
  await expect(quantity).toHaveValue("12");
});
