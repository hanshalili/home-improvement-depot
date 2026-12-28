import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";

test("an owner prepares and revokes a private approved payment without enabling charges", async ({ page, browser }, testInfo) => {
  const credentials = readFileSync(process.env.E2E_CREDENTIALS_PATH || ".local/admin-credentials.txt", "utf8");
  const fixtures = process.env.E2E_FIXTURE_PATH ? JSON.parse(readFileSync(process.env.E2E_FIXTURE_PATH, "utf8")) : null;
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(credentials)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(credentials)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.getByRole("heading", { name: "Good projects start here." })).toBeVisible();
  const oldest = fixtures?.oldest || await (async () => {
    const result = await page.request.post("/api/inquiries", { headers: { Origin: process.env.E2E_BASE_URL!, "Idempotency-Key": randomUUID() }, data: { name: "Cloudflare Payment Browser Test", email: "cloudflare-payment@example.invalid", type: "quote", message: "Synthetic Cloudflare payment workflow verification.", productIds: [], consent: true } });
    expect(result.status()).toBe(201);
    return result.json();
  })();
  await page.getByLabel("Search inquiries").fill(oldest.reference);
  await page.getByRole("button").filter({ hasText: oldest.reference }).click();
  const payments = page.getByRole("region", { name: "Approved payments" });
  await expect(payments.getByText("Payments disabled", { exact: true })).toBeVisible();
  const description = `Approved kitchen deposit ${testInfo.project.name} ${Date.now()}`;
  await payments.getByLabel("Amount (USD)").fill("500.25");
  await payments.getByLabel("Approved payment description").fill(description);
  await payments.getByRole("button", { name: "Prepare payment request" }).click();
  const request = payments.getByRole("article").filter({ hasText: description });
  await expect(request).toContainText("$500.25");
  await expect(request).toContainText("test · open");
  const privateUrl = await request.getByLabel("Private payment link").inputValue();
  const ownerAxe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(ownerAxe.violations.map((item) => ({ id: item.id, nodes: item.nodes.map((node) => node.target) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const customer = await browser.newContext();
  try {
    const customerPage = await customer.newPage();
    const response = await customerPage.goto(privateUrl);
    expect(response?.status()).toBe(200);
    await expect(customerPage.getByRole("heading", { name: "One step closer." })).toBeVisible();
    await expect(customerPage.getByText(description, { exact: true })).toBeVisible();
    await expect(customerPage.getByText("$500.25", { exact: true })).toBeVisible();
    await expect(customerPage.getByText(/Online payment is not configured for this preview/)).toBeVisible();
    await expect(customerPage.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(customerPage.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    const customerAxe = await new AxeBuilder({ page: customerPage }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(customerAxe.violations.map((item) => item.id)).toEqual([]);
    const privateApi = await customerPage.request.get(`/api/admin/inquiries/${oldest.id}/payment`);
    expect(privateApi.status()).toBe(401);
    const blocked = await customerPage.request.post("/api/payments/checkout", {
      headers: { Origin: process.env.E2E_BASE_URL! },
      data: { token: privateUrl.split("/").at(-1) },
    });
    expect(blocked.status()).toBe(503);
    await request.getByRole("button", { name: "Revoke unused link" }).click();
    await expect(request).toContainText("test · revoked");
    await customerPage.reload();
    await expect(customerPage.getByText(/This payment request is no longer available/)).toBeVisible();
    await expect(customerPage.getByRole("button", { name: /Pay/ })).toHaveCount(0);
  } finally { await customer.close(); }
});
