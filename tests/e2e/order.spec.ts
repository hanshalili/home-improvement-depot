import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const fits = (width: number) => document.documentElement.scrollWidth <= width + 1;

test("a pasted list of codes fills the cart, and unclear lines are asked about", async ({ page }) => {
  await page.goto("/order");
  const form = page.getByRole("form", { name: "Order by code" }), list = page.getByRole("region", { name: "Your checked list" });
  await form.getByLabel("Your list").fill("B36 x2\nW2730 x4\nW2703 x5\nSRZ25 x20");
  await form.getByRole("button", { name: "Check my list" }).click();
  // Cabinet codes are the same in every color, so nothing is chosen until the customer picks one.
  await expect(list.getByText("Choose a cabinet color above")).toHaveCount(2);
  await form.getByLabel("Cabinet color").selectOption({ label: "Slim Shaker Oak" });
  await form.getByRole("button", { name: "Check my list" }).click();
  await expect(list.getByLabel(/^Quantity of Slim Shaker Oak .*36/)).toHaveValue("2");
  await expect(list.getByLabel(/^Quantity of Slim Shaker Oak .*27" x 30"/)).toHaveValue("4");
  await expect(list.getByText("We could not find this code. Did you mean this?")).toBeVisible();
  await list.getByRole("button", { name: /^5 × .*W2730$/ }).click();
  const color = list.getByLabel(/^Color of/);
  await color.selectOption({ index: 1 });
  await expect(list.getByRole("heading", { name: "4 lines ready" })).toBeVisible();
  expect(await page.evaluate(fits, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await list.getByRole("button", { name: "Add 4 lines to cart" }).click();
  const cart = page.getByRole("dialog");
  // Both W2730 lines become one line of nine.
  await expect(cart.getByRole("listitem")).toHaveCount(3);
  await expect(cart.getByLabel(/^Quantity of Slim Shaker Oak .*27" x 30"/)).toHaveValue("9");
});

test("lines without an answer stay on the page when the rest is added", async ({ page }) => {
  await page.goto("/order");
  const form = page.getByRole("form", { name: "Order by code" }), list = page.getByRole("region", { name: "Your checked list" });
  await form.getByLabel("Cabinet color").selectOption({ label: "Slim Shaker Oak" });
  await form.getByLabel("Your list").fill("B36 x2, ZZZ999 x3");
  await form.getByRole("button", { name: "Check my list" }).click();
  await list.getByRole("button", { name: "Add 1 line to cart" }).click();
  await expect(form.getByRole("status")).toContainText("1 line added to your cart.");
  await expect(list.getByRole("heading", { name: "ZZZ999 x3" })).toBeVisible();
  await expect(list.getByRole("button", { name: /^Add/ })).toHaveCount(0);
});

test("searching for a cabinet code opens that cabinet with its size chosen", async ({ page }) => {
  await page.goto("/search?q=w2730");
  await page.getByRole("main").getByRole("link", { name: /^Slim Shaker Oak/ }).click();
  await expect(page).toHaveURL(/\/products\/cabinets-slim-shaker-oak\?size=/);
  await expect(page.getByLabel(/^Quantity of Slim Shaker Oak .*27" x 30"/)).toHaveValue("1");
});
