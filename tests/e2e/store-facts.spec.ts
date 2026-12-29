import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes" || process.env.SHOP_PREVIEW === "true", "The customer version shows what customers and the store's people each see.");

test("examples of missing store facts are only for the store's people, and the real facts reach customers once saved", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Both sizes share one shop, so the facts are saved once.");
  test.setTimeout(90_000);
  const visitor = await (await browser.newContext()).newPage();
  // A customer sees nothing that the store has not said.
  await visitor.goto("/contact");
  await expect(visitor.getByRole("contentinfo")).not.toContainText(/Example|0:00|Delivery and returns/);
  // The store's own pages are one row of logos, each with a spoken name.
  for (const [name, address] of [["Instagram", "https://www.instagram.com/thehomeimprovementdepot/"], ["Facebook", "https://www.facebook.com/people/Home-Improvement-Depot/61592187539383/"], ["Yelp", "https://www.yelp.com/biz/home-improvement-depot-el-centro"]]) await expect(visitor.getByRole("contentinfo").getByRole("link", { name, exact: true })).toHaveAttribute("href", address);
  expect(await visitor.getByRole("contentinfo").getByRole("link", { name: "Instagram", exact: true }).evaluate((link) => { const box = link.getBoundingClientRect(); return box.width >= 44 && box.height >= 44; })).toBe(true);
  await expect(visitor.getByRole("main")).not.toContainText(/Example|0:00|Store hours|Customer reviews/);
  expect((await visitor.goto("/delivery-returns"))!.status()).toBe(404);
  await visitor.goto("/products/flooring-a001-luxury-vinyl-plank");
  await expect(visitor.getByRole("main")).not.toContainText(/Example|\$000|Sold by the/);
  for (const bot of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "Mozilla/5.0"]) expect(await (await visitor.request.get("/contact", { headers: { "User-Agent": bot } })).text()).not.toMatch(/Needs Jimmy|0:00 to 0:00/);

  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.getByRole("tab", { name: "Promises" }).click();
  const board = page.getByRole("region", { name: "Store promises" });
  await expect(board.getByRole("region", { name: "Still missing" })).toContainText("Store hours");
  expect((await new AxeBuilder({ page }).include("section[aria-label='Store promises']").analyze()).violations).toEqual([]);

  // The signed-in person sees a labelled example where each fact will go.
  const owner = await page.context().newPage();
  await owner.goto("/contact");
  await expect(owner.getByRole("main")).toContainText("Mon to Fri, 0:00 to 0:00");
  await expect(owner.getByRole("main")).toContainText("Example. Needs Jimmy’s real info.");
  expect((await new AxeBuilder({ page: owner }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await owner.goto("/delivery-returns");
  await expect(owner.getByRole("main")).toContainText("Delivery costs $000");
  await owner.goto("/products/flooring-a001-luxury-vinyl-plank");
  await expect(owner.getByRole("main")).toContainText("$000.00, trade price $000.00");

  // The real facts replace the examples and reach customers.
  await board.getByLabel(/^Store hours/).fill("Test hours: weekdays 8 to 5");
  await board.getByLabel(/^Returns/).fill("Test returns: within 30 days.");
  await board.getByLabel("Google review link").fill("https://example.com/not-google");
  await board.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Paste the Google link/)).toBeVisible();
  await board.getByLabel("Google review link").fill("https://g.page/r/test-only/review");
  await board.getByLabel("Flooring is sold by the").fill("box");
  await board.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. The website now shows it.")).toBeVisible();
  await visitor.goto("/contact");
  await expect(visitor.getByRole("main")).toContainText("Test hours: weekdays 8 to 5");
  await expect(visitor.getByRole("contentinfo")).toContainText("Test hours: weekdays 8 to 5");
  await expect(visitor.getByRole("contentinfo").getByRole("link", { name: /Leave us a Google review/ }).first()).toHaveAttribute("href", "https://g.page/r/test-only/review");
  await expect(visitor.getByRole("contentinfo")).not.toContainText("Example");
  expect((await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await visitor.getByRole("contentinfo").getByRole("link", { name: "Delivery and returns" }).click();
  await expect(visitor.getByRole("main")).toContainText("Test returns: within 30 days.");
  await expect(visitor.getByRole("main")).not.toContainText(/Example|\$000/);
  await visitor.goto("/products/flooring-a001-luxury-vinyl-plank");
  await expect(visitor.getByRole("main")).toContainText("Sold by the");
  await expect(visitor.getByRole("main")).toContainText("box");
  await visitor.goto("/search?q=hours");
  await expect(visitor.getByRole("link", { name: "Store hours and directions" })).toBeVisible();

  // Put it back, so the other tests find the shop as it was.
  for (const label of [/^Store hours/, /^Returns/, "Google review link", "Flooring is sold by the"]) await board.getByLabel(label).fill("");
  await board.getByRole("button", { name: "Save" }).click();
  await expect(board.getByRole("region", { name: "Still missing" })).toContainText("Store hours");
  await visitor.goto("/contact");
  await expect(visitor.getByRole("main")).not.toContainText("Test hours");
  await visitor.context().close();
});
