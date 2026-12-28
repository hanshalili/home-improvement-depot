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
  await page.screenshot({ path: `docs/previews/home-${test.info().project.name}.png` });
});

test("catalog search, collection filters, and empty-state reset work", async ({ page }) => {
  const product = catalog().products[0];
  await page.goto("/products");
  await page.getByRole("searchbox", { name: "Search products" }).fill(product.name);
  await page.getByLabel("Filter by collection").selectOption(product.category);
  await expect(page.getByRole("link", { name: `View ${product.name}`, exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search products" }).fill("no-such-material-in-the-catalog");
  await expect(page.getByRole("heading", { name: "No matches this time." })).toBeVisible();
  await page.getByRole("button", { name: "Explore all products", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search products" })).toHaveValue("");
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
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: /Collections/ }).click();
  await expect(page).toHaveURL(/\/products$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("a real product can be selected and selection survives reload", async ({ page }) => {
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
  const seen = new Set<string>();
  for (const product of content.products) {
    expect(seen.has(product.slug), `Duplicate product slug: ${product.slug}`).toBe(false);
    seen.add(product.slug);
    expect(product.images.length, `Missing image: ${product.name}`).toBeGreaterThan(0);
    for (const image of product.images) expect(existsSync(join(process.cwd(), "public", image)), `Missing file: ${image}`).toBe(true);
    const response = await request.get(`/products/${product.slug}`);
    expect(response.status(), product.slug).toBe(200);
    const escapedName = product.name.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" })[character]!);
    expect(await response.text()).toContain(escapedName);
  }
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
