import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes" || process.env.SHOP_PREVIEW === "true", "Only for the shop as customers will get it.");

test("a customer types the square feet needed and gets whole boxes, in the cart and in the quote the store reads", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  // Other products have no calculator.
  await page.goto("/products/cabinets-gray-shaker");
  const buy = page.getByRole("complementary", { name: "Buy" });
  await expect(buy.getByRole("button", { name: /^Add to cart: / })).toBeVisible();
  await expect(buy.getByLabel("Square feet needed")).toHaveCount(0);
  await expect(buy).not.toContainText(/box/i);

  await page.goto("/products/flooring-a001-luxury-vinyl-plank");
  await expect(page.getByRole("main")).toContainText("30.17 sq ft");
  const boxes = buy.getByLabel(/^Quantity of /);
  await expect(buy).toContainText("1 box covers 30.17 sq ft");
  await buy.getByLabel("Square feet needed").fill("250");
  await expect(boxes).toHaveValue("9");
  await expect(buy).toContainText("9 boxes cover 271.53 sq ft");
  await buy.getByLabel("Square feet needed").fill("60.34");
  await expect(boxes).toHaveValue("2");
  await buy.getByRole("button", { name: /^Increase quantity/ }).click();
  await expect(buy).toContainText("3 boxes cover 90.51 sq ft");
  await expect(buy.getByLabel("Square feet needed")).toHaveValue("");
  await buy.getByLabel("Square feet needed").fill("250");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await buy.getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("9 boxes cover 271.53 sq ft");
  await expect(page.getByRole("dialog")).toContainText("Code A+001");

  // Choosing another series opens that series' own colors, and keeps the square feet typed.
  await page.goto("/products/flooring-a002-luxury-vinyl-plank");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A+002 Luxury Vinyl Plank");
  await buy.getByLabel("Square feet needed").fill("100");
  await expect(buy).toContainText("4 boxes cover 120.68 sq ft");
  const series = page.getByRole("region", { name: "Series" });
  await expect(series.getByRole("link")).toHaveText(["A+5.5 mm thickness", "C6.5 mm thickness", "K8 mm thickness"]);
  await expect(series.getByRole("link", { name: /^A\+/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Color" }).getByRole("link")).toHaveCount(6);
  await series.getByRole("link", { name: /^K/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("K001 Luxury Vinyl Plank");
  await expect(page.getByRole("region", { name: "Color" }).getByRole("link")).toHaveCount(5);
  await expect(buy.getByLabel("Square feet needed")).toHaveValue("100");
  await expect(buy).toContainText("5 boxes cover 113.15 sq ft");
  // The old code still finds the renamed floor.
  await page.goto("/search?q=a001");
  await expect(page.getByRole("main").getByRole("link", { name: /A\+001 Luxury Vinyl Plank/ }).first()).toBeVisible();
  await page.goto("/search?q=A%2B001");
  await expect(page.getByRole("main").getByRole("link", { name: /A\+001 Luxury Vinyl Plank/ }).first()).toBeVisible();

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main).toContainText("9 boxes cover 271.53 sq ft");
  await main.getByRole("button", { name: /^Increase quantity of A\+001/ }).click();
  await expect(main).toContainText("10 boxes cover 301.7 sq ft");
  if (testInfo.project.name === "mobile") return;

  const form = page.getByRole("form", { name: "Request a quote" });
  const name = `Floor ${Date.now()}`;
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill("floor@example.test");
  await form.getByText("Pick up at the showroom").click();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Check my order" }).click();
  const check = page.getByRole("dialog", { name: "Check your order" });
  await expect(check).toContainText("10 boxes cover 301.7 sq ft");
  await check.getByRole("button", { name: "Send quote request" }).click();
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeVisible();

  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  await owner.getByRole("button", { name: new RegExp(name) }).click();
  for (const text of ["10 boxes", "Covers 301.7 sq ft"]) await expect(owner.getByRole("region", { name: "Quote request" })).toContainText(text);
  await owner.context().close();
});

test("square feet typed while the page is still loading are kept", async ({ page }) => {
  let open = () => {};
  const gate = new Promise<void>((done) => { open = done; });
  await page.route("**/*.js", async (route) => { await gate; await route.continue(); });
  await page.goto("/products/flooring-c002-luxury-vinyl-plank", { waitUntil: "commit" });
  const buy = page.getByRole("complementary", { name: "Buy" });
  await buy.getByLabel("Square feet needed").fill("250");
  open();
  await expect(buy.getByText("12 boxes cover 271.56 sq ft")).toBeVisible();
  await expect(buy.getByLabel("Square feet needed")).toHaveValue("250");
});
