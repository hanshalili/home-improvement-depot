import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes", "The shop is off in this run.");

test("the store adds a product with colors, a photo and a code, customers can buy it, and it is removed again", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  const name = `Sample Slab ${testInfo.project.name}`, slug = `countertops-sample-slab-${testInfo.project.name}`, code = `SS-${testInfo.project.name.toUpperCase()}`;
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.getByRole("tab", { name: /^Products/ }).click();
  await page.getByRole("button", { name: "Add a product" }).click();
  const adding = page.getByRole("form", { name: "Add a product" });
  await adding.getByLabel("Collection").selectOption({ label: "Countertops" });
  await adding.getByLabel("Name").fill(name);
  await adding.getByLabel("White", { exact: true }).check();
  await adding.getByLabel("Gray", { exact: true }).check();
  expect((await new AxeBuilder({ page }).include("form").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  await adding.getByRole("button", { name: "Add product" }).click();

  // It opens straight away, so the photo and the code can be filled in.
  const editor = page.getByRole("form", { name: `Edit ${name}` });
  await expect(editor.getByLabel("White", { exact: true })).toBeChecked();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/products/${slug}`);
  await expect(visitor.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(visitor.getByRole("main").locator("img[src='/no-photo.svg']").first()).toBeVisible();
  await editor.locator("input[type=file]").setInputFiles({ name: "slab.png", mimeType: "image/png", buffer: readFileSync("public/media/logo-mark.png") });
  await expect(editor.getByRole("img", { name: `Photo 2 of ${name}` })).toBeVisible();
  await editor.getByLabel(`Code of ${name}`).fill(code);
  await editor.getByLabel("Description").fill("A sample slab for testing.");
  expect((await new AxeBuilder({ page }).include("form").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await editor.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText(`${name} is saved. The shop now shows it.`)).toBeVisible();

  await visitor.reload();
  await expect(visitor.getByRole("main")).toContainText("A sample slab for testing.");
  await expect(visitor.getByRole("main").locator("img[src='/no-photo.svg']")).toHaveCount(0);
  const box = visitor.getByRole("complementary", { name: "Buy" });
  await expect(visitor.getByRole("main")).toContainText(`Code ${code}`);
  await visitor.getByRole("group", { name: "Color" }).getByText("Gray", { exact: true }).click();
  expect((await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await box.getByRole("button", { name: /^Add .* to cart$/ }).click();
  await expect(visitor.getByRole("dialog")).toContainText(name);
  await visitor.goto(`/search?q=${encodeURIComponent(name)}`);
  await expect(visitor.getByRole("link", { name })).toBeVisible();
  await visitor.goto("/collections/countertops?color=Gray");
  await expect(visitor.getByRole("heading", { name })).toBeVisible();

  // Removing it takes it out of the shop, and a product that came with the website has no such button.
  await page.getByLabel("Search products").fill(name);
  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await editor.getByRole("button", { name: "Remove this product" }).click();
  await editor.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByText(`${name} is removed from the shop.`)).toBeVisible();
  expect((await visitor.goto(`/products/${slug}`))!.status()).toBe(404);
  await page.getByLabel("Search products").fill("Karatagin");
  await page.getByRole("button", { name: "Edit Karatagin" }).click();
  await expect(page.getByRole("form", { name: "Edit Karatagin" }).getByRole("button", { name: "Save product" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove this product" })).toHaveCount(0);
  await visitor.context().close();
});
