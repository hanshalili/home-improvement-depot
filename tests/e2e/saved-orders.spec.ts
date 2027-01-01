import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("a cart is saved under a job name, added again and removed", async ({ page }) => {
  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "No saved orders yet." })).toBeVisible();
  await page.goto("/order");
  const form = page.getByRole("form", { name: "Order by code" }), list = page.getByRole("region", { name: "Your checked list" });
  await form.getByLabel("Cabinet color").selectOption({ label: "Slim Shaker Oak" });
  await form.getByLabel("Your list").fill("B36 x2, W2730 x4");
  await form.getByRole("button", { name: "Check my list" }).click();
  await list.getByRole("button", { name: "Add 2 lines to cart" }).click();
  await expect(page.getByRole("dialog").getByRole("listitem")).toHaveCount(2);
  await page.goto("/cart");
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await summary.getByRole("button", { name: "Save this cart for later" }).click();
  await summary.getByLabel("Save it as").fill("PO 118");
  await summary.getByRole("button", { name: "Save cart" }).click();
  await expect(summary.getByRole("status")).toContainText("Saved as PO 118.");
  await summary.getByRole("link", { name: "See your saved orders" }).click();
  const saved = page.getByRole("main").locator("li").filter({ has: page.getByRole("heading", { name: "PO 118" }) });
  await expect(saved).toContainText("not sent · 6 pieces");
  await expect(saved).toContainText(/2 × Slim Shaker Oak/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  // The cart still has these products, so the page asks instead of doubling them.
  const wall = page.getByLabel(/^Quantity of Slim Shaker Oak .*27" x 30"/);
  for (const [answer, quantity] of [["Replace my cart", "4"], ["Add to my cart", "8"]]) {
    await saved.getByRole("button", { name: "Add to cart: PO 118" }).click();
    await expect(saved.getByText("Your cart already has products.")).toBeVisible();
    await expect(saved.getByRole("button", { name: "Add to my cart" })).toBeFocused();
    await expect(saved.getByRole("button", { name: "Replace my cart" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
    await saved.getByRole("button", { name: answer }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(wall).toHaveValue(quantity);
    await page.goto("/orders");
  }
  // An empty cart needs no question.
  await page.evaluate(() => localStorage.removeItem("hidepot-cart-v2"));
  await page.reload();
  await saved.getByRole("button", { name: "Add to cart: PO 118" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(wall).toHaveValue("4");
  await page.goto("/orders");
  await saved.getByRole("button", { name: "Remove PO 118" }).click();
  await saved.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByRole("heading", { name: "No saved orders yet." })).toBeVisible();
});
