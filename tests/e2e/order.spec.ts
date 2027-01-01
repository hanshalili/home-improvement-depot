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

test("a quantity that cannot be read is asked for, and boxes are read", async ({ page }) => {
  await page.goto("/order");
  const form = page.getByRole("form", { name: "Order by code" }), list = page.getByRole("region", { name: "Your checked list" });
  await form.getByLabel("Your list").fill("A001+ 12 boxes\nA002+ 250 sq ft");
  await form.getByRole("button", { name: "Check my list" }).click();
  await expect(list.getByRole("heading", { name: "1 line ready" })).toBeVisible();
  await expect(list.getByLabel("Quantity of A001+ Luxury Vinyl Plank", { exact: true })).toHaveValue("12");
  const floor = list.getByRole("button", { name: /A002\+ Luxury Vinyl Plank/ });
  await expect(floor).toHaveText(/^A002\+ Luxury Vinyl Plank/);
  await floor.click();
  const quantity = list.getByLabel("Quantity of A002+ Luxury Vinyl Plank", { exact: true });
  await expect(list.getByText("Type the quantity.")).toBeVisible();
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveValue("");
  await expect(list.getByRole("button", { name: "Add 1 line to cart" })).toBeVisible();
  expect(await page.evaluate(fits, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await quantity.fill("9");
  await expect(list).toContainText("9 boxes cover 271.53 sq ft");
  await expect(list.getByText("Type the quantity.")).toHaveCount(0);
  await expect(list.getByRole("button", { name: "Add 2 lines to cart" })).toBeVisible();
});

test("searching for a cabinet code opens that cabinet with its size chosen", async ({ page }) => {
  await page.goto("/search?q=w2730");
  await page.getByRole("main").getByRole("link", { name: /^Slim Shaker Oak/ }).click();
  await expect(page).toHaveURL(/\/products\/cabinets-slim-shaker-oak\?size=/);
  await expect(page.getByLabel(/^Quantity of Slim Shaker Oak .*27" x 30"/)).toHaveValue("1");
});

test("searching for a cabinet in words shows its size first, then the cabinets", async ({ page }) => {
  const main = page.getByRole("main"), links = main.getByRole("link");
  for (const [typed, size] of [["36 inch base cabinet", 'B36 Base Cabinet 36"'], ['wall cabinet 27" x 30"', 'W2730 Wall Cabinet 27" x 30"']]) {
    await page.goto(`/search?q=${encodeURIComponent(typed)}`);
    await expect(main.getByText("Choose a size to see the colors it comes in.")).toBeVisible();
    // The preview's sample cabinet has codes of its own, such as HID-WS-B36, for the same sizes.
    await expect(links.first(), typed).toContainText(size);
    await expect(main.getByRole("link", { name: size, exact: true })).toBeVisible();
    await expect(main.getByText("22 products", { exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: /^White Shaker/ })).toBeVisible();
  }
  expect(await page.evaluate(fits, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await main.getByRole("link", { name: 'W2730 Wall Cabinet 27" x 30"', exact: true }).click();
  await expect(main.getByText('Wall Cabinet 27" x 30" comes in 2 colors.')).toBeVisible();
  // A word for many sizes shows the cabinets themselves, and something the store does not list finds nothing.
  await page.goto("/search?q=white%20cabinet");
  await expect(main.getByText("4 products", { exact: true })).toBeVisible();
  await page.goto("/search?q=tile");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing found for “tile”");
});
