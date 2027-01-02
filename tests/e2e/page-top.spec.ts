import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";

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

const PRODUCTS = [
  { kind: "a floor's color", path: "/products/flooring-a001-luxury-vinyl-plank", group: "Color", to: /\/products\/flooring-a006/, pick: 5 },
  { kind: "a floor's series", path: "/products/flooring-a003-luxury-vinyl-plank", group: "Series", to: /\/products\/flooring-(?!a)/, pick: 2 },
  { kind: "a countertop's pattern", path: "/products/countertops-elizabeth", group: "Pattern", to: /\/products\/countertops-(?!elizabeth)/, pick: 7 },
];
for (const { kind, path, group, to, pick } of PRODUCTS) test(`choosing ${kind} keeps the page where it was`, async ({ page }) => {
  await page.goto(path);
  const choices = page.getByRole("region", { name: group, exact: true }), choice = choices.getByRole("link").nth(pick);
  // The row of colors slides sideways on a phone, and stays where it was too.
  await choice.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy({ top: 60, behavior: "instant" }));
  const place = async () => { const { x, y } = (await choice.boundingBox())!; return [Math.round(x), Math.round(y)]; };
  const before = await place();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
  await choice.click();
  await expect(page).toHaveURL(to);
  await expect(choice).toHaveAttribute("aria-current", "page");
  await page.waitForTimeout(600);
  const after = await place();
  for (const side of [0, 1]) expect(Math.abs(after[side] - before[side]), `${before} became ${after}`).toBeLessThan(3);
  // Opening something else still starts at the top.
  await page.getByRole("link", { name: "Home Improvement Depot home" }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(0);
});

test("choosing a size keeps the page where it was", async ({ page }) => {
  const stays = async (choice: Locator) => {
    await choice.scrollIntoViewIfNeeded();
    const before = (await choice.boundingBox())!.y;
    await choice.click();
    await page.waitForTimeout(300);
    expect(Math.abs((await choice.boundingBox())!.y - before)).toBeLessThan(3);
  };
  await page.goto("/products/countertops-elizabeth");
  for (const size of [1, 3, 0]) await stays(page.getByRole("group", { name: /^Size/ }).locator("label").nth(size));
  await page.goto("/products/cabinets-slim-shaker-oak");
  for (const type of ["Wall", "Base"]) await stays(page.getByRole("button", { name: type, exact: true }));
});
