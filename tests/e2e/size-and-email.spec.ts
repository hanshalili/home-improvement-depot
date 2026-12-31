import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const customers = process.env.SHOP_MODE === "quotes" && process.env.SHOP_PREVIEW !== "true";

test("a height the chosen width is not made in keeps the width and says so", async ({ page }) => {
  test.skip(customers, "The test shop's sizes are samples, which customers never see.");
  await page.goto("/products/cabinets-white-shaker");
  const buy = page.getByRole("complementary", { name: "Buy" });
  const width = page.getByRole("group", { name: "Width" }), height = page.getByRole("group", { name: "Height" });
  await page.getByRole("button", { name: "Wall", exact: true }).click();
  // Before a width is chosen, a height says which width comes with it.
  await height.getByRole("radio", { name: '15"' }).click();
  await expect(height.getByRole("status")).toHaveText('This is 30" wide. Choose another width above if you need it.');
  await width.getByRole("radio", { name: '36"' }).click();
  await expect(width.getByRole("status")).toHaveText('We changed it to 30" high, the closest size we list.');
  await expect(buy).toContainText('36"W x 12"D x 30"H');
  await height.getByRole("radio", { name: '15"' }).click();
  await expect(height.getByRole("status")).toHaveText('36" wide only comes 30" high. For 15" high, choose another width above.');
  await expect(width.getByRole("radio", { name: '36"' })).toBeChecked();
  await expect(height.getByRole("radio", { name: '30"' })).toBeChecked();
  await expect(buy).toContainText('36"W x 12"D x 30"H');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await buy.getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText('Size: 36"W x 12"D x 30"H');
});

test("an email address that cannot be right is caught at its box, before the last check", async ({ page }) => {
  test.skip(!customers, "Only for the shop as customers will get it.");
  await page.goto("/products/cabinets-gray-shaker");
  await page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Gray Shaker");
  await page.goto("/cart");
  const form = page.getByRole("form", { name: "Request a quote" }), email = form.getByLabel("Email address");
  await form.getByLabel("Your name").fill("Test Customer");
  await email.fill("test@bad");
  await form.getByLabel("Phone number").focus();
  await expect(form.getByText("Enter a valid email address.")).toBeVisible();
  await form.getByLabel("Delivery address, or city and ZIP code").fill("El Centro 92243");
  await form.getByRole("checkbox", { name: /^I agree/ }).check();
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(page.getByRole("dialog", { name: "Check your order" })).toHaveCount(0);
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await email.fill("test@example.com");
  await expect(form.getByText("Enter a valid email address.")).toHaveCount(0);
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(page.getByRole("dialog", { name: "Check your order" })).toBeVisible();
});

test("the project form catches a wrong email address too", async ({ page }) => {
  test.skip(!customers, "Only for the shop as customers will get it.");
  await page.goto("/quote?type=general");
  const email = page.getByLabel(/^Email address/);
  await email.fill("test@bad");
  await email.blur();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
});
