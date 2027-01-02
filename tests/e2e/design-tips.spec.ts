import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.skip(process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes", "The shop is off in this run.");
const FLOOR = "/products/flooring-a001-luxury-vinyl-plank";
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test("adding to the cart is confirmed at once, even while the cart is still loading", async ({ page }) => {
  await page.goto(FLOOR);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/cart", async (route) => { await held; await route.continue(); });
  const add = page.getByRole("button", { name: /^Add to cart: / });
  await add.click();
  const drawer = page.getByRole("dialog", { name: "Your cart" });
  await expect(drawer).toContainText("A001+ Luxury Vinyl Plank is in your cart.", { timeout: 1000 });
  await expect(add.locator(".icon-swap")).toHaveAttribute("data-on", "true");
  release();
  await expect(drawer.getByRole("spinbutton")).toHaveValue("1");
  await page.keyboard.press("Escape");
  await expect(page.locator(".header-count")).toHaveClass(/pulse/);
  await expect(add.locator(".icon-swap")).toHaveAttribute("data-on", "false");
});

test("a slow page shows a line at the top until it arrives", async ({ page }) => {
  await page.goto("/about");
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/contact/, async (route) => { await held; await route.continue(); });
  await page.getByRole("main").getByRole("link", { name: /visit|contact|talk/i }).first().click();
  await expect(page.locator(".page-progress")).toBeVisible({ timeout: 1000 });
  release();
  await expect(page).toHaveURL(/\/contact/);
  await expect(page.locator(".page-progress")).toHaveCount(0);
});

test("long filters start short, and rarely used ones start closed", async ({ page, isMobile }) => {
  await page.goto("/products");
  if (isMobile) await page.getByRole("button", { name: "Filters", exact: true }).click();
  const color = page.getByRole("group", { name: "Color" });
  await expect(color.getByRole("checkbox")).toHaveCount(8);
  await page.getByRole("button", { name: /^Show all \d+ \(Color\)$/ }).click();
  expect(await color.getByRole("checkbox").count()).toBeGreaterThan(10);
  const depth = page.getByRole("group", { name: "Depth" });
  await expect(depth).toBeHidden();
  await page.locator("summary", { hasText: "Depth" }).click();
  await expect(depth).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test("products seen before are offered again, and the steps show how far a quote is", async ({ page }) => {
  await page.goto("/products/cabinets-white-shaker");
  // The page notes a product a moment after it opens. Leaving sooner would skip it.
  await page.waitForFunction((id) => localStorage.getItem("hidepot-viewed-v1")?.includes(id), "cabinets-white-shaker");
  await page.goto(FLOOR);
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  const viewed = page.getByRole("region", { name: "Recently viewed" });
  await expect(viewed.getByRole("link")).toHaveText(["White Shaker"]);
  expect(await fits(page)).toBe(true);
  await page.goto("/cart");
  await expect(viewed.getByRole("link")).toHaveCount(2);
  await page.goto(FLOOR);
  await page.getByRole("button", { name: /^Add to cart: / }).click();
  await page.getByRole("link", { name: "Review and request a quote" }).click();
  await expect(page.getByRole("list", { name: "Steps to your quote" }).locator("[aria-current=step]")).toContainText("Your details");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await fits(page)).toBe(true);
});

test("photos can be swiped on a phone, and the last one resists", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Swiping is for touch screens.");
  await page.goto(FLOOR);
  const photo = page.locator(".product-main-image");
  const swipe = (by: number, let_go = true) => photo.evaluate(async (box, [distance, release]) => {
    const { left, top, width } = box.getBoundingClientRect(), x = left + width / 2, y = top + 80;
    const send = (type: string, at: number) => box.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: at, clientY: y }));
    send("pointerdown", x); send("pointermove", x + Number(distance));
    if (release) send("pointerup", x + Number(distance));
    await new Promise((resolve) => setTimeout(resolve, 50));
    return new DOMMatrix(getComputedStyle(box.querySelector(".product-slide")!).transform).m41;
  }, [by, let_go] as const);
  await swipe(-140);
  await expect(page.getByRole("button", { name: /^View image 2/ })).toHaveAttribute("aria-pressed", "true");
  const pulled = await swipe(-140, false);
  expect(pulled).toBeLessThan(-20);
  expect(pulled).toBeGreaterThan(-90);
});
