import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { GET as seeLink, POST as makeLink } from "../../app/api/admin/inquiries/[id]/shopify/route";
import { POST as readCart } from "../../app/api/cart/route";
import { POST as checkOut } from "../../app/api/checkout/route";
import { POST as estimateCart } from "../../app/api/checkout/estimate/route";
import { POST as readReceipt } from "../../app/api/checkout/status/route";
import { POST as sendQuote } from "../../app/api/quotes/route";
import { isShopifyAddress, quoteReason } from "../../lib/checkout";
import { createSession, hashPassword, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { addCustomer, createCustomerSession, CUSTOMER_COOKIE } from "../../lib/server/customers";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { savePriceList } from "../../lib/server/price-list";
import { findShopItems, getShopItems } from "../../lib/server/shop";
import { checkoutAvailable, forgetShopifyPass } from "../../lib/server/shopify";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { cartTotals, priceFor } from "../../lib/shop";

const origin = "http://127.0.0.1:3000", store = "hid-test.myshopify.com";
const visitor = issueVisitorToken;
let directory = "", ownerCookie = "", ready = "", cabinet = "";
const realFetch = globalThis.fetch;

/** A stand-in for Shopify that adds up draft orders as the real one does. */
interface Line { title: string; quantity: number; originalUnitPriceWithCurrency: { amount: string }; appliedDiscount?: { value: number }; requiresShipping: boolean }
interface Draft { lineItems: Line[]; shippingLine?: { priceWithCurrency: { amount: string } }; shippingAddress?: { zip: string }; email?: string; tags: string[] }
const shop = { development: true, test: true, drafts: new Map<string, Draft>(), paid: new Set<string>(), calls: [] as string[], invoice: `https://${store}/1/invoices/abc`, skew: 0 };
const set = (value: number) => ({ shopMoney: { amount: value.toFixed(2) } });
function sums(draft: Draft) {
  const goods = draft.lineItems.reduce((sum, line) => sum + line.quantity * (Number(line.originalUnitPriceWithCurrency.amount) - (line.appliedDiscount?.value ?? 0)), 0) + shop.skew;
  const tax = Math.round(goods * 8) / 100;
  return { subtotalPriceSet: set(goods), totalTaxSet: set(tax), totalPriceSet: set(goods + tax + Number(draft.shippingLine?.priceWithCurrency.amount ?? 0)) };
}
globalThis.fetch = (async (url: string, init: RequestInit) => {
  assert.ok(String(url).startsWith(`https://${store}/admin/`));
  const body = JSON.parse(String(init.body));
  if (String(url).endsWith("/oauth/access_token")) { shop.calls.push("token"); return Response.json({ access_token: "synthetic", expires_in: 86399 }); }
  const { query, variables } = body as { query: string; variables: { input: Draft & { id: string }; id: string } };
  const name = /draftOrder\w*|shop/.exec(query)![0];
  shop.calls.push(name);
  const data = name === "shop" ? { shop: { myshopifyDomain: store, plan: { partnerDevelopment: shop.development } } }
    : name === "draftOrderCalculate" ? { [name]: { userErrors: [], calculatedDraftOrder: { ...sums(variables.input), availableShippingRates: variables.input.shippingAddress!.zip === "00000" ? [] : [{ title: "Express", price: { amount: "90.0" } }, { title: "Local", price: { amount: "45.5" } }] } } }
    : name === "draftOrderCreate" ? (() => { const id = `gid://shopify/DraftOrder/${shop.drafts.size + 1}`; shop.drafts.set(id, variables.input); return { [name]: { userErrors: [], draftOrder: { id, invoiceUrl: shop.invoice, ...sums(variables.input) } } }; })()
    : name === "draftOrderDelete" ? { [name]: { userErrors: [], deletedId: variables.input.id } }
    : { draftOrder: { ...sums(shop.drafts.get(variables.id)!), order: shop.paid.has(variables.id) ? { name: "#1001", test: shop.test, displayFinancialStatus: "PAID", ...sums(shop.drafts.get(variables.id)!) } : null } };
  return Response.json({ data });
}) as typeof fetch;

const request = (path: string, body: unknown, cookie = "") => new Request(`${origin}${path}`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "Idempotency-Key": randomUUID(), Cookie: `${VISITOR_COOKIE}=${visitor()}; ${cookie}` }, body: JSON.stringify(body) });
const total = (items: Record<string, number>, percent = 0) => cartTotals(findShopItems(Object.keys(items), percent).map((item) => ({ price: item.price, quantity: items[item.id] }))).totalCents;

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-shopify-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "shop.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false" });
  delete process.env.CATALOG_PATH;
  const ownerId = upsertOwner("owner@example.test", randomBytes(24).toString("base64url")).id;
  ownerCookie = `${SESSION_COOKIE}=${createSession(ownerId)}`;
  process.env.SHOP_PREVIEW = "true";
  ready = "fixtures-f-sm2318-18g";
  // Made-up price for one sink, on top of the test list's cabinets.
  savePriceList(readFileSync("tests/fixtures/price-list.csv", "utf8").replace(new RegExp(`^${ready},.*$`, "m"), `${ready},SINK-1,,,,,,,,,149.99,in stock,,yes`), ownerId);
  cabinet = getShopItems().find(({ category, price }) => category === "cabinets" && price)!.id;
  assert.equal(quoteReason(findShopItems([ready])), null, "the test price list needs a product that can be paid for");
});
beforeEach(() => {
  Object.assign(process.env, { SHOP_PREVIEW: "true", SHOP_MODE: "", APP_ORIGIN: origin, SHOPIFY_CHECKOUT: "test", SHOPIFY_STORE: store, SHOPIFY_TEST_STORE: "", SHOPIFY_CLIENT_ID: "synthetic-id", SHOPIFY_CLIENT_SECRET: "synthetic-secret" });
  forgetShopifyPass();
  Object.assign(shop, { development: true, test: true, invoice: `https://${store}/1/invoices/abc`, skew: 0, calls: [] });
  getDatabase().exec("DELETE FROM rate_limits");
});
after(() => { globalThis.fetch = realFetch; closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("the live website can never use test checkout", async () => {
  assert.equal(checkoutAvailable(), true);
  Object.assign(process.env, { SHOP_PREVIEW: "", SHOP_MODE: "quotes" });
  assert.equal(checkoutAvailable(), false);
  assert.equal((await checkOut(request("/api/checkout", { items: { [ready]: 1 }, receive: "delivery", shownTotalCents: 0 }))).status, 409);
  process.env.SHOP_PREVIEW = "true";
  process.env.SHOPIFY_STORE = "hid-test.myshopify.com.example.test";
  assert.equal(checkoutAvailable(), false);
  assert.deepEqual(shop.calls, []);
});

test("a store that can take real money is refused before any order is made", async () => {
  shop.development = false;
  const items = { [ready]: 1 };
  assert.equal((await checkOut(request("/api/checkout", { items, receive: "delivery", shownTotalCents: total(items) }))).status, 503);
  assert.deepEqual(shop.calls, ["token", "shop"]);
});

test("the real store works only when it is named, and only for orders Shopify marks as tests", async () => {
  shop.development = false;
  const items = { [ready]: 1 }, buy = () => checkOut(request("/api/checkout", { items, receive: "delivery", shownTotalCents: total(items) }));
  process.env.SHOPIFY_TEST_STORE = "another-store.myshopify.com";
  assert.equal((await buy()).status, 503);
  process.env.SHOPIFY_TEST_STORE = store;
  const made = await buy();
  assert.equal(made.status, 200);
  const { receipt } = await made.json() as { receipt: string };
  shop.paid.add([...shop.drafts.keys()].at(-1)!);
  const state = () => readReceipt(request("/api/checkout/status", { receipt }));
  assert.equal(((await (await state()).json()) as { paid: boolean }).paid, true);
  shop.test = false;
  assert.equal((await state()).status, 409);
  Object.assign(process.env, { SHOP_PREVIEW: "", SHOP_MODE: "quotes" });
  assert.equal(checkoutAvailable(), false);
});

test("kitchens, products without a price and unchecked stock go through a quote", async () => {
  const fine = { category: "fixtures", price: priceFor(100, 0), stock: "in-stock" as const };
  assert.equal(quoteReason([fine]), null);
  assert.equal(quoteReason([fine, { ...fine, category: "cabinets" }]), "sizes");
  assert.equal(quoteReason([{ ...fine, price: null }]), "price");
  assert.equal(quoteReason([{ ...fine, stock: null }]), "stock");
  const items = { [ready]: 1, [cabinet]: 1 };
  assert.equal((await checkOut(request("/api/checkout", { items, receive: "pickup", shownTotalCents: total(items) }))).status, 409);
  assert.deepEqual(shop.calls, []);
});

test("delivery, tax and pickup are worked out from our own prices", async () => {
  const items = { [ready]: 3 }, goods = total(items), tax = Math.round(goods * 0.08);
  const ask = async (receive: string, zip: string) => (await estimateCart(request("/api/checkout/estimate", { items, receive, zip }))).json();
  assert.deepEqual(await ask("delivery", "92243"), { deliveryCents: 4550, deliveryName: "Local", taxCents: tax, totalCents: goods + tax + 4550 });
  assert.deepEqual(await ask("pickup", ""), { deliveryCents: 0, deliveryName: "", taxCents: tax, totalCents: goods + tax });
  assert.equal((await ask("delivery", "00000")).deliveryCents, null);
  assert.equal((await estimateCart(request("/api/checkout/estimate", { items, receive: "delivery", zip: "" }))).status, 422);
  assert.equal(shop.calls.filter((call) => call === "token").length, 1);
});

test("checking out sends the customer's own discount and refuses an old total", async () => {
  const id = addCustomer(getDatabase(), { name: "Trade", email: "trade@example.test" }, hashPassword("synthetic-password"));
  getDatabase().prepare("UPDATE customers SET discount_percent=15 WHERE id=?").run(id);
  const cookie = `${CUSTOMER_COOKIE}=${createCustomerSession(id)}`, items = { [ready]: 7 };
  assert.equal((await checkOut(request("/api/checkout", { items, receive: "delivery", shownTotalCents: total(items) }, cookie))).status, 409);
  const response = await checkOut(request("/api/checkout", { items, receive: "delivery", shownTotalCents: total(items, 15) }, cookie));
  assert.equal(response.status, 200);
  const { url, receipt } = await response.json();
  assert.ok(isShopifyAddress(url));
  const [draftId, draft] = [...shop.drafts].at(-1)!;
  assert.equal(draft.email, "trade@example.test");
  assert.ok(draft.tags.includes("TEST"));
  assert.ok(!receipt.includes("DraftOrder"));
  const state = async () => (await readReceipt(request("/api/checkout/status", { receipt }))).json();
  assert.deepEqual(await state(), { paid: false, orderName: "" });
  shop.paid.add(draftId);
  assert.deepEqual(await state(), { paid: true, orderName: "#1001" });
  assert.equal((await readReceipt(request("/api/checkout/status", { receipt: draftId }))).status, 422);
});

test("a strange address or a different total from Shopify stops the checkout", async () => {
  const items = { [ready]: 1 }, body = { items, receive: "pickup", shownTotalCents: total(items) };
  shop.invoice = "https://hid-test.myshopify.com.example.test/pay";
  assert.equal((await checkOut(request("/api/checkout", body))).status, 502);
  shop.invoice = `https://${store}/1/invoices/abc`; shop.skew = 1;
  assert.equal((await checkOut(request("/api/checkout", body))).status, 502);
  assert.equal(isShopifyAddress("http://hid-test.myshopify.com/"), false);
  assert.equal(isShopifyAddress("https://x@hid-test.myshopify.com/"), false);
});

test("the store turns a kitchen quote into one payment link and sees when it is paid", async () => {
  const items = { [cabinet]: 2 };
  const sent = await sendQuote(request("/api/quotes", { name: "Kitchen", email: "kitchen@example.test", phone: "", consent: true, website: "", receive: "delivery", address: "El Centro 92243", notes: "", job: "", extras: [], items, shownTotalCents: total(items) }));
  assert.equal(sent.status, 201);
  const { id } = getDatabase().prepare("SELECT id FROM inquiries LIMIT 1").get() as { id: string };
  const context = { params: Promise.resolve({ id }) }, path = `/api/admin/inquiries/${id}/shopify`;
  const body = { prices: { [cabinet]: 20_000 }, deliveryCents: 7_500, other: { name: "Fillers", cents: 1_250 } };
  assert.equal((await makeLink(request(path, body), context)).status, 401);
  assert.equal((await makeLink(request(path, { ...body, prices: {} }, ownerCookie), context)).status, 422);
  const made = await makeLink(request(path, body, ownerCookie), context);
  assert.equal(made.status, 201);
  const { link } = await made.json();
  assert.equal(link.paid, false);
  assert.equal(link.totalCents, 41_250 + 3_300 + 7_500);
  // A second link takes the first one back, so nobody can pay twice.
  shop.calls = [];
  assert.equal((await makeLink(request(path, body, ownerCookie), context)).status, 201);
  assert.ok(shop.calls.includes("draftOrderDelete"));
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM shopify_links").get() as { count: number }).count, 1);
  shop.paid.add([...shop.drafts.keys()].at(-1)!);
  const seen = await (await seeLink(new Request(`${origin}${path}`, { headers: { Cookie: ownerCookie } }), context)).json();
  assert.deepEqual([seen.link.paid, seen.link.orderName], [true, "#1001"]);
  assert.equal((await makeLink(request(path, body, ownerCookie), context)).status, 409);
});

test("the cart says whether checkout is on", async () => {
  const ask = async () => (await (await readCart(request("/api/cart", { ids: [ready] }))).json()).checkout;
  assert.equal(await ask(), true);
  process.env.SHOPIFY_CHECKOUT = "";
  assert.equal(await ask(), false);
});
