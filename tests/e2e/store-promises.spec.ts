import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the store promises a quote time, customers read it and the request shows its date", async ({ page, browser }, testInfo) => {
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.getByRole("tab", { name: "Promises" }).click();
  const board = page.getByRole("region", { name: "Store promises" });
  await expect(board).toContainText("Customers read: Nothing yet.");
  await board.getByLabel(/^Send every quote within/).fill("2");
  await board.getByLabel(/^Hold the prices/).fill("30");
  await board.getByLabel(/^Mobile number customers can text/).fill("(760) 555-0100");
  const promise = "We send your quote within 2 business days. The prices in it are held for 30 days.";
  await expect(board).toContainText(promise);
  expect((await new AxeBuilder({ page }).include("section[aria-label='Store promises']").analyze()).violations).toEqual([]);
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  await board.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. The website now shows it.")).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  const name = `Promise ${testInfo.project.name}`;
  await visitor.goto("/send-list");
  await expect(visitor.getByRole("main")).toContainText(promise);
  await expect(visitor.getByRole("contentinfo").getByRole("link", { name: "Text us at (760) 555-0100" })).toHaveAttribute("href", "sms:+17605550100?&body=");
  await visitor.goto("/products/countertops-karatagin");
  await expect(visitor.getByRole("link", { name: "Text us about this" })).toHaveAttribute("href", "sms:+17605550100?&body=Question%20about%20Karatagin%3A%20");
  await visitor.goto("/quote");
  await expect(visitor.getByRole("main")).toContainText(promise);
  await visitor.getByLabel(/^Your name/).fill(name);
  await visitor.getByLabel(/^Email address/).fill("promise@example.test");
  await visitor.getByRole("textbox", { name: /project|message/i }).first().fill("A quote for a small kitchen, please.");
  await visitor.getByRole("checkbox").last().check();
  await visitor.getByRole("main").locator("form button.button-primary").last().click();
  await expect(visitor.locator(".request-success")).toContainText(promise);
  await visitor.context().close();

  await page.getByRole("tab", { name: /^Inquiries/ }).click();
  await page.getByLabel("Search inquiries").fill(name);
  const row = page.getByRole("button", { name: new RegExp(name) });
  await expect(row).toContainText(/Quote promised by \w{3}, \w{3} \d/);
  await row.click();
  await expect(page.getByRole("region", { name: "Inquiry detail" })).toContainText("with its prices held for 30 days");
  // Put it back, so the other tests find the shop as it was.
  await page.getByRole("tab", { name: "Promises" }).click();
  await board.getByLabel(/^Send every quote within/).fill("");
  await board.getByLabel(/^Hold the prices/).fill("");
  await board.getByLabel(/^Mobile number customers can text/).fill("");
  await board.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. The website now shows it.")).toBeVisible();
});
