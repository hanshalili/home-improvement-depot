import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.skip(process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes", "The shop is off in this run.");

/** Opens a page and holds its code back, so choices land before the page has started, as on a slow phone. */
async function openSlowly(page: Page, path: string) {
  let start = () => {};
  const started = new Promise<void>((resolve) => { start = resolve; });
  await page.route("**/*.js", async (route) => { await started; await route.continue(); });
  await page.goto(path, { waitUntil: "commit" });
  return start;
}
const addButton = (page: Page) => page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / });

test("Add to cart tapped while the page is still loading counts once, with the square feet typed before it", async ({ page }) => {
  const start = await openSlowly(page, "/products/flooring-a003-luxury-vinyl-plank");
  const cart = page.getByRole("dialog"), boxes = cart.getByLabel(/^Quantity of /).and(page.getByRole("spinbutton"));
  await page.getByLabel("Square feet needed").fill("250");
  // Nothing seems to happen yet, so people tap again.
  await addButton(page).click();
  await addButton(page).click();
  await expect(cart).toHaveCount(0);
  start();
  await expect(cart).toContainText("A003+ Luxury Vinyl Plank");
  await expect(boxes).toHaveValue("9");
  // From now on every tap counts, and the early one is not repeated.
  await page.keyboard.press("Escape");
  await expect(cart).toHaveCount(0);
  await addButton(page).click();
  await expect(boxes).toHaveValue("10");
});

test("Add to cart tapped in a list while the page is still loading counts", async ({ page }) => {
  const start = await openSlowly(page, "/collections/flooring");
  await page.getByRole("main").getByRole("button", { name: /^Add to cart: / }).nth(1).click();
  start();
  const cart = page.getByRole("dialog");
  await expect(cart.getByRole("listitem")).toHaveCount(1);
});

test("a listed size tapped while the page is still loading counts", async ({ page }) => {
  test.skip(process.env.SHOP_PREVIEW !== "true", "The test price list has made-up sizes, which only the preview shows.");
  const start = await openSlowly(page, "/products/cabinets-white-shaker");
  const size = page.getByRole("group", { name: "Width" }).getByRole("radio", { name: '12"' });
  await size.check();
  start();
  await expect(addButton(page)).toBeVisible();
  await expect(size).toBeChecked();
  await expect(page).toHaveURL(/\?size=/);
});
