import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Catalog } from "../../lib/types";

function credentials() {
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH || ".local/admin-credentials.txt", "utf8");
  const email = /^Email: (.+)$/m.exec(source)?.[1];
  const password = /^Password: (.+)$/m.exec(source)?.[1];
  if (!email || !password) throw new Error("Run npm run setup:admin before testing the owner workflow.");
  return { email, password };
}

test("a customer request persists and the signed-in owner can manage it", async ({ page }, testInfo) => {
  const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
  const product = catalog.products[0];
  const name = `Presentation Test ${testInfo.project.name} ${Date.now()}`;
  const message = `Owner presentation integration test: planning a kitchen with ${product.name}.`;
  const savesProducts = process.env.SHOP_PREVIEW !== "true" && process.env.SHOP_MODE !== "quotes";
  await page.goto(`/products/${product.slug}`);
  if (savesProducts) await page.getByRole("button", { name: `Add ${product.name} to quote selection`, exact: true }).click();
  await page.goto("/quote");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email address").fill("presentation@example.com");
  await page.getByLabel("A little about your project").fill(message);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Send your request" }).click();
  const referenceElement = page.getByText(/^HID-\d{8}-[A-F0-9]{8}$/);
  await expect(referenceElement).toBeVisible();
  const reference = (await referenceElement.textContent())!;

  await page.goto("/admin");
  const owner = credentials();
  await page.getByLabel("Email address").fill(owner.email);
  await page.getByLabel("Password", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.getByRole("heading", { name: "Good projects start here." })).toBeVisible();
  await page.getByLabel("Search inquiries").fill(reference);
  await page.getByRole("button").filter({ hasText: reference }).click();
  await expect(page.getByText(message, { exact: true })).toBeVisible();
  if (savesProducts) await expect(page.getByRole("region", { name: "Inquiry detail" }).getByText(product.name, { exact: true })).toBeVisible();
  await page.getByLabel("Project status").selectOption("contacted");
  await expect(page.getByRole("status")).toContainText(/saved|updated/i);
  await page.reload();
  await page.getByLabel("Search inquiries").fill(reference);
  await page.getByRole("button").filter({ hasText: reference }).click();
  await expect(page.getByLabel("Project status")).toHaveValue("contacted");

  await page.getByRole("tab", { name: /^Products/ }).click();
  await page.getByLabel("Search products").fill(product.name);
  try {
    await page.getByRole("button", { name: `Hide ${product.name}`, exact: true }).click();
    await expect(page.getByRole("button", { name: `Publish ${product.name}`, exact: true })).toBeVisible();
    expect((await page.request.get(`/products/${product.slug}`)).status()).toBe(404);
    expect(await (await page.request.get("/sitemap.xml")).text()).not.toContain(`/products/${product.slug}</loc>`);
  } finally {
    const restored = await page.request.patch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
      headers: { origin: process.env.E2E_BASE_URL || "http://127.0.0.1:3000" },
      data: { published: true },
    });
    expect(restored.status()).toBe(200);
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Owner workspace." })).toBeVisible();
  expect((await page.request.get("/api/admin/inquiries")).status()).toBe(401);
});

test("private data and mutations reject unauthenticated or foreign-origin requests", async ({ request }) => {
  const list = await request.get("/api/admin/inquiries");
  expect(list.status()).toBe(401);
  const crossOrigin = await request.post("/api/inquiries", {
    headers: { origin: "https://unrelated.example", "idempotency-key": "presentation-csrf-check" },
    data: { name: "Presentation Test" },
  });
  expect(crossOrigin.status()).toBe(403);
  const product = await request.patch("/api/admin/products/unknown", {
    headers: { origin: process.env.E2E_BASE_URL || "http://127.0.0.1:3000" },
    data: { published: false },
  });
  expect(product.status()).toBe(401);
});
