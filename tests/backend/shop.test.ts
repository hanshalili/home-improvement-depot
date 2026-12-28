import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { POST as login } from "../../app/api/account/login/route";
import { POST as logout } from "../../app/api/account/logout/route";
import { POST as signup } from "../../app/api/account/signup/route";
import { PATCH as setDiscount } from "../../app/api/admin/customers/[id]/route";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { createCustomerSession, CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS, getSessionCustomer, listCustomers } from "../../lib/server/customers";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { getShopItems, shopEnabled } from "../../lib/server/shop";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { cartTotals, formatMoney, priceFor, sizeOf } from "../../lib/shop";

const origin = "http://127.0.0.1:3000";
const password = randomBytes(12).toString("base64url");
let directory = "";
let ownerCookie = "";

function request(path: string, body?: unknown, cookie = "", method = "POST") {
  return new Request(`${origin}${path}`, { method, headers: { Origin: origin, "Content-Type": "application/json", Cookie: `${VISITOR_COOKIE}=${issueVisitorToken()}; ${cookie}` }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const tokenOf = (response: Response) => new RegExp(`${CUSTOMER_COOKIE}=([^;]*)`).exec(response.headers.get("set-cookie") || "")?.[1];
const discount = (id: string, discountPercent: unknown, cookie = ownerCookie) => setDiscount(request(`/api/admin/customers/${id}`, { discountPercent }, cookie, "PATCH"), { params: Promise.resolve({ id }) });
async function register(name: string) {
  const response = await signup(request("/api/account/signup", { name, email: `${name}@example.test`, password }));
  assert.equal(response.status, 201);
  return { token: tokenOf(response)!, id: getSessionCustomer(tokenOf(response))!.id };
}

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-shop-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "shop.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_PREVIEW: "true" });
  delete process.env.CATALOG_PATH;
  ownerCookie = `${SESSION_COOKIE}=${createSession(upsertOwner("owner@example.test", randomBytes(24).toString("base64url")).id)}`;
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("discounted prices round to whole cents and add up", () => {
  assert.deepEqual(priceFor(33662, 20), { listCents: 33662, priceCents: 26930, saveCents: 6732, percent: 20 });
  assert.equal(priceFor(33662, 0).saveCents, 0);
  assert.equal(formatMoney(26930), "$269.30");
  assert.deepEqual(cartTotals([{ price: priceFor(33662, 20), quantity: 3 }, { price: priceFor(1000, 20), quantity: 1 }]), { listCents: 101986, totalCents: 81590, saveCents: 20396 });
  assert.equal(sizeOf({ width: 6, depth: 24, height: 34.5 }), '6"W x 24"D x 34-1/2"H');
});

test("sample prices cannot be switched on for a public address", async () => {
  const live = { SHOP_PREVIEW: "true", APP_ORIGIN: "https://thehomeimprovementdepot.com", NODE_ENV: "production", TRUST_PROXY: "true", TRUSTED_IP_HEADER: "cf-connecting-ip", DATA_ENCRYPTION_KEY: "a".repeat(64) };
  assert.equal(shopEnabled(live), false);
  assert.equal(shopEnabled({ APP_ORIGIN: origin }), false);
  process.env.SHOP_PREVIEW = "false";
  try {
    assert.deepEqual(getShopItems(), []);
    assert.equal((await signup(request("/api/account/signup", { name: "Nobody", email: "nobody@example.test", password }))).status, 404);
  } finally { process.env.SHOP_PREVIEW = "true"; }
});

test("each customer gets the discount the store set for them", async () => {
  const first = await register("first");
  const second = await register("second");
  assert.equal(getSessionCustomer(first.token)?.discountPercent, 0);
  assert.equal((await discount(first.id, 20)).status, 200);
  assert.equal((await discount(second.id, 35)).status, 200);
  const priceOf = (token: string) => getShopItems(getSessionCustomer(token)!.discountPercent).find((item) => item.sku === "HID-WS-SPB9")!.price.priceCents;
  assert.equal(priceOf(first.token), 26930);
  assert.equal(priceOf(second.token), 21880);
  assert.equal(getShopItems()[0].price.saveCents, 0);
});

test("only the store can set a discount, within limits", async () => {
  const customer = await register("limited");
  assert.equal((await discount(customer.id, 50, `${CUSTOMER_COOKIE}=${customer.token}`)).status, 401);
  assert.equal((await discount(customer.id, 50, `${SESSION_COOKIE}=${customer.token}`)).status, 401);
  for (const value of [-1, 91, 12.5, "20", null]) assert.equal((await discount(customer.id, value)).status, 422);
  assert.equal((await discount("missing", 10)).status, 404);
  const attempt = await signup(request("/api/account/signup", { name: "Greedy", email: "greedy@example.test", password, discountPercent: 90 }));
  assert.equal(attempt.status, 422);
  assert.equal(getSessionCustomer(customer.token)?.discountPercent, 0);
});

test("sign-in, sign-out and expiry work, and personal details are encrypted", async () => {
  const customer = await register("private");
  assert.equal((await signup(request("/api/account/signup", { name: "Again", email: "PRIVATE@example.test", password }))).status, 409);
  assert.equal((await login(request("/api/account/login", { email: "private@example.test", password: "wrong-password" }))).status, 401);
  assert.equal((await login(request("/api/account/login", { email: "unknown@example.test", password }))).status, 401);
  const response = await login(request("/api/account/login", { email: "Private@Example.test", password }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie")!, /HttpOnly/i);
  const token = tokenOf(response)!;
  await logout(request("/api/account/logout", undefined, `${CUSTOMER_COOKIE}=${token}`));
  assert.equal(getSessionCustomer(token), null);
  assert.ok(getSessionCustomer(customer.token));
  const now = Date.now();
  const expiring = createCustomerSession(customer.id, now);
  assert.equal(getSessionCustomer(expiring, now + CUSTOMER_SESSION_SECONDS * 1000), null);
  assert.ok(listCustomers().some((row) => row.email === "private@example.test"));
  assert.doesNotMatch(JSON.stringify(getDatabase().prepare("SELECT * FROM customers").all()), /private|example\.test/);
});
