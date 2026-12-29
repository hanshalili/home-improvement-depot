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
const addButton = (page: Page) => page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add .* to cart$/ });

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
