import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes" && process.env.SHOP_PREVIEW !== "true", "The shop is off in this run.");

test("a new page opens at its top, and going back returns to the place that was left", async ({ page }) => {
  const down = () => page.evaluate(() => Math.round(scrollY));
  await page.goto("/");
  const tile = page.getByRole("main").locator('a[href^="/collections/"]').last();
  await tile.scrollIntoViewIfNeeded();
  const left = await down();
  expect(left).toBeGreaterThan(300);
  await tile.click();
  await expect(page).toHaveURL(/\/collections\//);
  await expect.poll(down).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(down).toBeGreaterThan(left - 200);
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await page.getByRole("contentinfo").getByRole("link", { name: "All collections" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect.poll(down).toBe(0);
});
