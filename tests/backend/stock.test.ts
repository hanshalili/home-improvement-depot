import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { PUT as putStock } from "../../app/api/admin/stock/route";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { closeDatabases } from "../../lib/server/db";
import { priceListSummary, restorePriceList } from "../../lib/server/price-list";
import { getShopItems } from "../../lib/server/shop";
import { getStockBoard, stockCheckedOn } from "../../lib/server/stock";

const origin = "http://127.0.0.1:3000", green = "cabinets-slim-shaker-green", handle = "hardware-srz23-cabinet-handle";
let directory = "", ownerId = "", cookie = "";
const save = (changes: object[], listId = getStockBoard().listId, as = cookie) => putStock(new Request(`${origin}/api/admin/stock`, { method: "PUT", headers: { Origin: origin, Cookie: as, "Content-Type": "application/json" }, body: JSON.stringify({ listId, changes }) }));
const line = (id: string) => getStockBoard().lines.find((one) => one.id === id)!;
const stocks = (id: string) => [...new Set(getShopItems().filter((item) => item.productId === id).map(({ stock, wait }) => `${stock} ${wait}`.trim()))].sort();

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-stock-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "stock.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_MODE: "quotes", SHOP_PREVIEW: "false" });
  ownerId = upsertOwner("owner@example.test", randomBytes(12).toString("base64url")).id;
  cookie = `${SESSION_COOKIE}=${createSession(ownerId)}`;
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("nothing is in stock until the store says so, as its price list does for countertops", () => {
  assert.ok(getStockBoard().lines.every(({ id, status, checkedAt }) => checkedAt === null && (status === "unknown") !== id.startsWith("countertops-")));
  assert.equal(stockCheckedOn(green), null);
});

test("a whole line, a few sizes and a wait time are saved in one step that can be undone", async () => {
  const start = priceListSummary().listId, copies = priceListSummary().copies.length;
  assert.equal((await save([{ id: green, status: "in stock" }], start, "")).status, 401);
  assert.equal((await save([{ id: green, status: "in stock" }, { id: handle, status: "order only", wait: "2 to 3 weeks" }])).status, 200);
  assert.equal(priceListSummary().copies.length, copies + 1);
  assert.deepEqual(stocks(green), ["in-stock"]);
  assert.deepEqual(stocks(handle), ["order-only 2 to 3 weeks"]);
  assert.equal(line(green).status, "in-stock");
  assert.match(stockCheckedOn(green)!, /^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
  assert.match(stockCheckedOn(green, "es")!, /^\d{1,2} de [a-z]+ de \d{4}$/);
  assert.equal((await save([{ id: green, status: "order only", wait: "6 weeks", codes: "b09, B12" }])).status, 200);
  assert.deepEqual(stocks(green), ["in-stock", "order-only 6 weeks"]);
  assert.match(line(green).summary, /in stock, 2 order only/);
  assert.equal(stockCheckedOn(green), null, "a few sizes do not mean the whole line was checked");
  assert.ok(stockCheckedOn(handle), "other products keep their day");
  restorePriceList(start, ownerId);
  assert.deepEqual(stocks(green), ["null"]);
  assert.equal(stockCheckedOn(handle), null, "a day never stands beside a stock status it was not about");
});

test("confirming changes only the day, and a mistake changes nothing", async () => {
  assert.equal((await save([{ id: handle, status: "in stock" }])).status, 200);
  const list = priceListSummary().listId;
  assert.equal((await save([{ id: handle, status: "same" }])).status, 200);
  assert.equal(priceListSummary().listId, list);
  for (const [changes, status] of [[[{ id: handle, status: "order only" }], 422], [[{ id: green, status: "in stock", codes: "B09, NOPE" }], 422], [[{ id: "gone", status: "in stock" }], 404], [[], 422], [[{ id: green, status: "plenty" }], 422]] as [object[], number][]) assert.equal((await save(changes)).status, status);
  assert.equal((await save([{ id: green, status: "in stock" }], "older-list")).status, 409);
  assert.equal(priceListSummary().listId, list);
  assert.deepEqual(stocks(green), ["null"]);
});
