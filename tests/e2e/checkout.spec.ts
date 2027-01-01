import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SINK = "fixtures-f-sm2318-18g";
/** Shopify never answers in these tests. The pages get the answers it would give, and the server's own part has its own tests. */
async function open(page: Page, category = "fixtures") {
  await page.route("**/api/cart", async (route) => {
    const response = await route.fetch(), body = await response.json();
    await route.fulfill({ response, json: { ...body, checkout: true, items: body.items.map((item: object) => ({ ...item, category, stock: "in-stock", sample: true, price: { listCents: 14999, priceCents: 14999, saveCents: 0, percent: 0 } })) } });
  });
  await page.route("**/api/checkout/estimate", (route) => {
    const { zip, receive } = route.request().postDataJSON();
    return route.fulfill({ json: receive === "pickup" ? { deliveryCents: 0, deliveryName: "", taxCents: 2325, totalCents: 32323 } : zip === "99999" ? { deliveryCents: null, deliveryName: "", taxCents: 0, totalCents: 29998 } : { deliveryCents: 4900, deliveryName: "Local delivery", taxCents: 2325, totalCents: 37223 } });
  });
  await page.addInitScript((id) => { if (!sessionStorage.getItem("filled")) { sessionStorage.setItem("filled", "1"); localStorage.setItem("hidepot-cart", JSON.stringify({ [id]: 2 })); } }, SINK);
  await page.goto("/cart");
}

test("a ready cart shows delivery and tax, then opens the payment page", async ({ page }) => {
  await open(page);
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary.getByRole("button", { name: "Check out" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Request a quote" })).toHaveCount(0);
  await summary.getByLabel("ZIP code").fill("92243");
  await summary.getByRole("button", { name: "See delivery and tax" }).click();
  await expect(summary.getByText("$372.23")).toBeVisible();
  // Another quantity makes the old total wrong, so it goes away.
  await page.getByRole("button", { name: /^(Increase|Add one|More)/ }).first().click();
  await expect(summary.getByText("$372.23")).toHaveCount(0);
  await summary.getByLabel("ZIP code").fill("99999");
  await summary.getByRole("button", { name: "See delivery and tax" }).click();
  await expect(summary.getByText(/no delivery price for that ZIP code/)).toBeVisible();
  await expect(summary.getByRole("button", { name: "Check out" })).toBeDisabled();
  await summary.getByLabel("Pick up at the showroom").check();
  await page.route("https://hid-test.myshopify.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Payment page</h1>" }));
  await page.route("**/api/checkout", (route) => route.fulfill({ json: { url: "https://hid-test.myshopify.com/1/invoices/abc", receipt: "sealed" } }));
  await summary.getByRole("button", { name: "Check out" }).click();
  await expect(page.getByRole("heading", { name: "Payment page" })).toBeVisible();
  // Coming back without paying keeps the cart. Coming back after paying empties it.
  let paid = false;
  await page.route("**/api/checkout/status", (route) => route.fulfill({ json: { paid, orderName: paid ? "#1001" : "" } }));
  await page.goto("/cart");
  await expect(summary.getByRole("button", { name: "Check out" })).toBeEnabled();
  paid = true;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Thank you. Your order is paid." })).toBeVisible();
  await expect(page.getByText("#1001")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
});

test("a kitchen order still asks for a quote, and any cart can", async ({ page }) => {
  await open(page, "cabinets");
  await expect(page.getByRole("form", { name: "Request a quote" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check out" })).toHaveCount(0);
  await page.unroute("**/api/cart");
  await open(page);
  await page.getByRole("button", { name: "Ask for a quote instead" }).click();
  await expect(page.getByRole("form", { name: "Request a quote" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check out" })).toBeVisible();
});
