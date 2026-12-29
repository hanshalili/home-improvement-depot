import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the store sets stock in the dashboard and customers see it with the day it was checked", async ({ page, browser }, testInfo) => {
  // Each project uses its own product, because both share one shop.
  const [name, slug] = testInfo.project.name === "mobile" ? ["Karatagin", "countertops-karatagin"] : ["Black Shaker", "cabinets-black-shaker"];
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.getByRole("tab", { name: "Stock" }).click();
  const board = page.getByRole("region", { name: "Stock" });
  await expect(board.getByRole("button", { name: "Nothing to save yet" })).toBeDisabled();
  await board.getByLabel("Find a product").fill(name);
  await board.getByLabel(`Stock of ${name}`, { exact: true }).selectOption("order only");
  await board.getByLabel(`Usual wait for ${name}`, { exact: true }).fill("2 to 3 weeks");
  expect((await new AxeBuilder({ page }).include("section[aria-label=Stock]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  await board.getByRole("button", { name: "Save 1 product" }).click();
  await expect(page.getByText("Stock is saved for 1 product. The shop now shows it.")).toBeVisible();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/products/${slug}`);
  const box = visitor.getByRole("complementary", { name: "Buy" });
  await expect(box).toContainText("Order only, usually 2 to 3 weeks");
  await expect(box).toContainText(/Our team checked this on [A-Z][a-z]+ \d/);
  // Put it back, so the other tests find the shop as it was.
  await board.getByLabel(`Stock of ${name}`, { exact: true }).selectOption({ label: "Not sure" });
  await board.getByRole("button", { name: "Save 1 product" }).click();
  await expect(board.getByRole("button", { name: "Nothing to save yet" })).toBeVisible();
  await visitor.reload();
  await expect(box).toContainText("Ask about availability");
  await visitor.context().close();
});
