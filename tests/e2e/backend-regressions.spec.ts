import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

const origin = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";

function fixture() {
  if (!process.env.E2E_FIXTURE_PATH) throw new Error("Use npm run test:e2e so regression checks get isolated fixtures.");
  return JSON.parse(readFileSync(process.env.E2E_FIXTURE_PATH, "utf8")) as { oldest: { id: string; reference: string; name: string }; notifications: Record<string, { id: string; reference: string; name: string }>; seeded: number };
}

async function signIn(page: Page) {
  const text = readFileSync(process.env.E2E_CREDENTIALS_PATH || ".local/admin-credentials.txt", "utf8");
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(text)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(text)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.getByRole("heading", { name: "Good projects start here." })).toBeVisible();
}

test("an owner can page through more than 300 requests and search the oldest private contact", async ({ page }) => {
  const { oldest, seeded } = fixture();
  await signIn(page);
  const overview = await (await page.request.get("/api/admin/inquiries")).json();
  expect(overview.stats.total).toBeGreaterThanOrEqual(seeded);
  await expect(page.getByRole("tab", { name: /^Inquiries/ })).toContainText(String(overview.stats.total));
  const navigation = page.getByRole("navigation", { name: "Inquiry pages" });
  await page.getByLabel("Requests per page").selectOption("100");
  await expect(navigation).toContainText("Page 1 of 4");
  for (let number = 2; number <= 4; number++) {
    await page.getByRole("button", { name: "Next inquiry page" }).click();
    await expect(navigation).toContainText(`Page ${number} of 4`);
  }
  await expect(page.getByRole("button").filter({ hasText: oldest.reference })).toBeVisible();
  await page.getByLabel("Search inquiries").fill("oldest@example.test");
  await expect(navigation).toContainText("of 1");
  await page.getByRole("button").filter({ hasText: oldest.reference }).click();
  await expect(page.getByRole("region", { name: "Inquiry detail" }).getByRole("heading", { name: oldest.name })).toBeVisible();
  expect(page.url()).not.toContain("oldest@example.test");
  expect(page.url()).not.toContain("q=");
  const query = await page.request.post("/api/admin/inquiries", { headers: { Origin: origin }, data: { page: 1, pageSize: 25, status: "new", q: "oldest@example.test" } });
  expect(query.status()).toBe(200);
  const result = await query.json();
  expect(result.inquiries.some((item: { id: string }) => item.id === oldest.id)).toBe(true);
  expect(result.stats.total).toBeGreaterThanOrEqual(seeded);
  expect(result.pagination.totalItems).toBe(1);
});

test("the owner can find and safely requeue an exhausted notification", async ({ page }, testInfo) => {
  const target = fixture().notifications[testInfo.project.name];
  await signIn(page);
  const before = await (await page.request.get("/api/admin/notifications")).json();
  await page.getByRole("button", { name: "Show requests needing attention" }).click();
  await page.getByLabel("Search inquiries").fill(target.reference);
  await page.getByRole("button").filter({ hasText: target.reference }).click();
  const detail = page.getByRole("region", { name: "Inquiry detail" });
  await expect(page.getByRole("button", { name: "Retry staff notification" })).toBeVisible();
  await page.getByRole("button", { name: "Retry staff notification" }).click();
  await expect(page.getByRole("status")).toContainText(/queued/i);
  await expect(detail).toContainText("Queued");
  const stored = await page.request.get(`/api/admin/inquiries/${target.id}`);
  expect(stored.status()).toBe(200);
  const result = await stored.json();
  expect(result.inquiry.notification.state).toBe("pending");
  expect(result.inquiry.notification.retryCycle).toBe(1);
  expect(result.inquiry.notification.attempts).toBe(0);
  const diagnostics = await page.request.get("/api/admin/notifications");
  expect(diagnostics.status()).toBe(200);
  expect((await diagnostics.json()).queue.deadLetter).toBe(before.queue.deadLetter - 1);
});

test("the authenticated owner inbox is accessible and fits desktop and phone widths", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("region", { name: "Customer inquiries" })).toHaveAttribute("aria-busy", "false");
  // Signing in refreshes the page, and the title is replaced a moment after the content.
  await expect(page).toHaveTitle(/Owner workspace/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map((item) => ({ id: item.id, nodes: item.nodes.map((node) => node.target) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("a slow status update cannot overwrite a newer owner search", async ({ page }) => {
  const { oldest } = fixture();
  await signIn(page);
  await page.getByLabel("Search inquiries").fill(oldest.reference);
  await page.getByRole("button").filter({ hasText: oldest.reference }).click();
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const intercepted = new Promise<void>((resolve) => { entered = resolve; });
  const pattern = `**/api/admin/inquiries/${oldest.id}`;
  await page.route(pattern, async (route) => {
    if (route.request().method() === "PATCH") { entered(); await gate; }
    await route.continue();
  });
  try {
    await page.getByLabel("Project status").selectOption("contacted");
    await intercepted;
    await page.getByLabel("Search inquiries").fill("a-search-with-no-matching-projects");
    await expect(page.getByRole("heading", { name: "No matching requests." })).toBeVisible();
    release();
    await expect(page.getByRole("status")).toContainText(/updated|saved/i);
    await expect(page.getByRole("region", { name: "Customer inquiries" })).toHaveAttribute("aria-busy", "false");
    await expect(page.getByLabel("Search inquiries")).toHaveValue("a-search-with-no-matching-projects");
    await expect(page.getByRole("heading", { name: "No matching requests." })).toBeVisible();
    await expect(page.getByLabel("Project status")).toHaveValue("contacted");
  } finally {
    release();
    await page.unroute(pattern);
    await page.request.patch(`/api/admin/inquiries/${oldest.id}`, { headers: { Origin: origin }, data: { status: "new" } });
  }
});

test("one browser hitting its request limit does not block a second browser", async ({ browser }) => {
  const first = await browser.newContext({ baseURL: origin });
  const second = await browser.newContext({ baseURL: origin });
  try {
    await first.request.get("/quote");
    await second.request.get("/quote");
    const options = () => ({ headers: { Origin: origin, "Idempotency-Key": randomUUID() }, data: { name: "Synthetic incomplete request" } });
    for (let attempt = 0; attempt < 12; attempt++) expect((await first.request.post("/api/inquiries", options())).status()).toBe(422);
    expect((await first.request.post("/api/inquiries", options())).status()).toBe(429);
    expect((await second.request.post("/api/inquiries", options())).status()).toBe(422);
  } finally {
    await first.close();
    await second.close();
  }
});
