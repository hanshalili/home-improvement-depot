import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { POST as readCart } from "../../app/api/cart/route";
import { POST as sendQuote } from "../../app/api/quotes/route";
import { matchOrder, readOrderText } from "../../lib/order-list";
import { orderText, pickupNote, quoteSteps } from "../../lib/quote";
import { searchCodes, searchResults, toSearchIndex, withSizeCodes } from "../../lib/search";
import { readPublishedProducts } from "../../lib/server/catalog";
import { upsertOwner } from "../../lib/server/auth";
import { closeDatabases } from "../../lib/server/db";
import { listInquiries } from "../../lib/server/inquiries";
import { currentPriceListId, priceListCells, readPriceList } from "../../lib/server/price-list";
import { findShopItems, getShopItems } from "../../lib/server/shop";
import { staffEmailHtml } from "../../lib/server/staff-email";
import { getStockBoard, saveStock } from "../../lib/server/stock";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { cartTotals, offerOf, priceFor } from "../../lib/shop";

const WIDTHS = [26, 36, 42, 52];
/** The store's price list of January 1, 2027: the list price at each width, the widths it marks as out of stock, and the percentage off for everyone. */
const STORE_LIST: Record<string, { name: string; code: string; list: number[]; out: number[]; deal: number }> = {
  "countertops-crystal-gray": { name: "Gray Crystal", code: "FS-1112", list: [389, 489, 689, 789], out: [], deal: 15 },
  "countertops-crystal-silver-white": { name: "Crystal Silver White", code: "FS-1108", list: [389, 489, 689, 789], out: [42, 52], deal: 0 },
  "countertops-elizabeth": { name: "Elizabeth", code: "FS-1401", list: [489, 689, 789, 889], out: [52], deal: 0 },
  "countertops-half-lamp-years": { name: "Half-Lamp Years", code: "FS-1733", list: [489, 789, 889, 1089], out: [36, 42, 52], deal: 15 },
  "countertops-karatagin": { name: "Karatagin", code: "FS-1749", list: [489, 789, 889, 1089], out: [52], deal: 0 },
  "countertops-lange-glacier": { name: "Lange Glacier", code: "FS-1763", list: [489, 789, 889, 1089], out: [], deal: 15 },
  "countertops-bright-moon": { name: "Bright Moon", code: "FS-1713", list: [489, 789, 889, 1089], out: [42, 52], deal: 0 },
  "countertops-elegant-glacier": { name: "Elegant Glacier", code: "FS-1712", list: [489, 789, 889, 1089], out: [], deal: 15 },
  "countertops-margerie-glacier": { name: "Margerie Glacier", code: "FS-1764", list: [489, 789, 889, 1089], out: [], deal: 15 },
};
let directory = "";

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-countertops-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "shop.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: "http://127.0.0.1:3000", TRUST_PROXY: "false", SHOP_MODE: "quotes", SHOP_PREVIEW: "false" });
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("every countertop comes in the store's four sizes, with its code, list price and stock", () => {
  const items = getShopItems().filter(({ category }) => category === "countertops");
  assert.equal(items.length, 36);
  for (const [id, { name, code, list, out }] of Object.entries(STORE_LIST)) assert.deepEqual(
    items.filter(({ productId }) => productId === id).map((item) => [item.productName, item.code, item.option, item.size?.width, item.size?.length, item.price?.listCents, item.stock]),
    WIDTHS.map((width, index) => [name, `${code}-${width}`, `${width}" x 110"`, width, 110, list[index] * 100, out.includes(width) ? "out-of-stock" : "in-stock"]), name);
});

test("five colors are 15% off the list price for everyone, and the others cost the list price", () => {
  for (const [id, { name, list, deal }] of Object.entries(STORE_LIST)) assert.deepEqual(
    getShopItems().filter(({ productId }) => productId === id).map(({ price }) => [price?.priceCents, price?.percent, price?.deal ?? false]),
    list.map((dollars) => [dollars * (100 - deal), deal, deal > 0]), name);
  assert.equal(getShopItems().find(({ code }) => code === "FS-1733-26")!.price!.priceCents, 41565);
});

test("a deal and a customer's own discount never add up, the larger one counts", () => {
  const deal = { listCents: 48900, priceCents: 41565, saveCents: 7335, percent: 15, deal: true };
  assert.deepEqual(priceFor(48900, 0, 15), deal);
  assert.deepEqual(priceFor(48900, 10, 15), deal);
  assert.deepEqual(priceFor(48900, 20, 15), { listCents: 48900, priceCents: 39120, saveCents: 9780, percent: 20 });
  assert.equal(getShopItems(20).find(({ code }) => code === "FS-1733-26")!.price!.percent, 20);
});

test("the price list takes a deal beside a price, and explains a mistake", () => {
  const read = (price: string, stock: string, deal: string) => readPriceList(`product,code,option,type,width,length,height,depth,details,drawing,price,stock,wait,sample,show,deal\ncountertops-elizabeth,X-26,"26"" x 110""",,26,110,,,,,${price},${stock},,,,${deal}\n`, new Set(["countertops-elizabeth"]));
  for (const [deal, percent] of [["15", 15], ["15%", 15], ["", 0]] as const) assert.deepEqual(read("489", "in stock", deal).rows.map(({ dealPercent }) => dealPercent), [percent], deal);
  for (const deal of ["0", "91", "12.5", "-5", "half"]) assert.match(read("489", "in stock", deal).problems[0], /Row 2 needs a whole percentage from 1 to 90 under deal/, deal);
  assert.match(read("", "in stock", "15").problems[0], /Row 2 has a deal, which needs a price/);
  assert.equal(read("489", "Out of stock", "").rows[0].stock, "out-of-stock");
  assert.match(read("489", "gone", "").problems[0], /"in stock", "order only", "out of stock" or nothing under stock/);
  // A list saved before deals existed has no such column, and still loads.
  assert.deepEqual(readPriceList(`product,code,option,type,width,length,height,depth,details,drawing,price,stock,wait,sample\ncountertops-elizabeth,,,,,,,,,,489,,,\n`, new Set(["countertops-elizabeth"])), { rows: [{ productId: "countertops-elizabeth", code: "", option: "", size: null, details: [], listCents: 48900, dealPercent: 0, stock: null, wait: "", sample: false, hidden: false }], problems: [] });
});

test("the price a product starts at is the price of a size that can be bought", () => {
  const sizes = getShopItems().filter(({ productId }) => productId === "countertops-elizabeth");
  const only = (...widths: number[]) => sizes.map((item) => ({ ...item, stock: widths.includes(item.size!.width!) ? "in-stock" as const : "out-of-stock" as const }));
  assert.equal(offerOf(sizes).price!.priceCents, 48900);
  assert.equal(offerOf(only(42, 52)).price!.priceCents, 78900);
  assert.equal(offerOf(only()).price!.priceCents, 48900, "nothing is in stock, so the lowest price is shown");
});

const origin = "http://127.0.0.1:3000";
const post = (path: string, body: unknown) => new Request(`${origin}${path}`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID(), Cookie: `${VISITOR_COOKIE}=${issueVisitorToken()}` }, body: JSON.stringify(body) });
const contact = { name: "Quote Person", email: "quote-person@example.test", phone: "", receive: "pickup", address: "", notes: "", website: "", consent: true };
const quote = (body: object) => sendQuote(post("/api/quotes", { ...contact, ...body }));
const FLOOR = "flooring-a001-luxury-vinyl-plank";

test("countertops are picked up, and delivery of anything else can still be chosen", async () => {
  const [top] = findShopItems(["fs-1733-26"]), [floor] = findShopItems([FLOOR]);
  assert.deepEqual([pickupNote([top]), pickupNote([top, floor]), pickupNote([floor]), pickupNote([])], ["all", "some", null, null]);
  const refused = await quote({ items: { "fs-1733-26": 1 }, shownTotalCents: 41565, receive: "delivery", address: "El Centro 92243" });
  assert.equal(refused.status, 422);
  assert.match((await refused.json()).fieldErrors.receive[0], /local pickup only/);
  assert.equal((await quote({ items: { "fs-1733-26": 1 }, shownTotalCents: 41565 })).status, 201);
  assert.equal((await quote({ items: { "fs-1733-26": 1, [FLOOR]: 2 }, shownTotalCents: 41565, receive: "delivery", address: "El Centro 92243" })).status, 201);
  const mixed = listInquiries().find(({ order }) => order?.lines.length === 2)!.order!;
  assert.deepEqual(mixed.lines.map(({ pickup }) => pickup ?? false), [true, false]);
  assert.ok(quoteSteps(mixed).includes("Agree on a pickup day for the countertops, which are local pickup only"));
  assert.match(orderText(mixed), /Delivery\nLocal pickup only: Half-Lamp Years 26" x 110"$/);
});

test("a size that is out of stock cannot be put in a cart or a quote, and the cart can say which one it was", async () => {
  const found = await (await readCart(post("/api/cart", { ids: ["fs-1733-52", "fs-1733-26", "gone"] }))).json();
  assert.deepEqual(found.items.map(({ id }: { id: string }) => id), ["fs-1733-26"]);
  assert.deepEqual(found.outOfStock.map(({ id, productName, option }: { id: string; productName: string; option: string }) => [id, productName, option]), [["fs-1733-52", "Half-Lamp Years", '52" x 110"']]);
  assert.equal((await quote({ items: { "fs-1733-52": 1 }, shownTotalCents: 92565 })).status, 409);
});

test("what a deal saves and what a customer's own discount saves are two amounts", () => {
  const lines = [{ price: priceFor(48900, 10, 15), quantity: 2 }, { price: priceFor(10000, 10), quantity: 1 }];
  assert.deepEqual(cartTotals(lines), { listCents: 107800, totalCents: 92130, saveCents: 15670, dealCents: 14670, ownCents: 1000, unpriced: 0 });
  const line = { id: "a", code: "FS-1733-26", name: 'Half-Lamp Years 26" x 110"', size: '26"W x 110"L', quantity: 2, price: priceFor(48900, 0, 15), stock: "in-stock" as const, wait: "", sample: false };
  const order = { lines: [line], discountPercent: 0, discountName: "", receive: "pickup" as const }, text = orderText(order);
  for (const part of ["$415.65 each (15% off the list price of $489.00), $831.30 together", "List price: $978.00", "Deals: -$146.70", "Total before tax and delivery: $831.30"]) assert.ok(text.includes(part), `${part}\n${text}`);
  assert.doesNotMatch(text, /Discount|0%\)/);
  const html = staffEmailHtml({ title: "Quote", reference: "HID-1", link: "https://example.test", order, items: [] });
  assert.match(html, /Deals/);
  assert.doesNotMatch(html, />Discount</);
});

test("a typed SKU finds every size of the color, and the exact size", async () => {
  const items = getShopItems(), read = (text: string) => matchOrder(readOrderText(text), items, "")[0];
  assert.deepEqual(read("FS-1112 x2").choices.map(({ item }) => item.code), WIDTHS.map((width) => `FS-1112-${width}`));
  assert.equal(read("FS-1112-26 x2").item?.id, "fs-1112-26");
  const all = toSearchIndex(readPublishedProducts()), index = { ...all, items: withSizeCodes(all.items, items), codes: searchCodes(items) };
  for (const typed of ["FS-1112", "fs1112", "FS-1112-26"]) {
    const { sizes, products } = searchResults(index, typed);
    assert.deepEqual([sizes.length, products.map(({ name }) => name)], [0, ["Gray Crystal"]], typed);
  }
});

test("the stock page can mark a size as out of stock, and says how many are", () => {
  const owner = upsertOwner("owner@example.test", randomBytes(24).toString("base64url")).id;
  const line = () => getStockBoard().lines.find(({ id }) => id === "countertops-elizabeth")!;
  assert.equal(line().summary, "3 in stock, 1 out of stock");
  saveStock({ listId: currentPriceListId(), changes: [{ id: "countertops-elizabeth", status: "out of stock", codes: "FS-1401-42" }] }, owner);
  assert.equal(line().summary, "2 in stock, 2 out of stock");
  const row = priceListCells().find(({ code }) => code === "FS-1401-42")!;
  assert.deepEqual([row.price, row.stock], ["789", "out of stock"]);
});
