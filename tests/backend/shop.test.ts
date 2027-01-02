import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { POST as login } from "../../app/api/account/login/route";
import { POST as logout } from "../../app/api/account/logout/route";
import { POST as signup } from "../../app/api/account/signup/route";
import { POST as askTrade } from "../../app/api/account/trade/route";
import { PATCH as setDiscount } from "../../app/api/admin/customers/[id]/route";
import { createSession, SESSION_COOKIE, hashPassword, upsertOwner } from "../../lib/server/auth";
import { addCustomer, createCustomerSession, CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS, getSessionCustomer, listCustomers } from "../../lib/server/customers";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { deleteLevel, listLevels, saveLevel } from "../../lib/server/customers";
import { getInquiry } from "../../lib/server/inquiries";
import { runWithNotificationEnvironment, type StaffEmail } from "../../lib/server/notification-transport";
import { processNotificationOutbox } from "../../lib/server/outbox";
import { currentPriceListCsv, parseCsv, priceListSummary, readPriceList, savePriceList } from "../../lib/server/price-list";
import { readSourceCatalog } from "../../lib/server/catalog";
import { accountsEnabled, findShopItems, getShopItems, shopEnabled, shopMode } from "../../lib/server/shop";
import { GET as downloadList, PATCH as changeList, POST as compareList, PUT as uploadList } from "../../app/api/admin/price-list/route";
import { DELETE as removeLevel, PUT as putLevel } from "../../app/api/admin/levels/route";
import { POST as readCart } from "../../app/api/cart/route";
import { POST as sendQuote } from "../../app/api/quotes/route";
import startingPriceList from "../../data/starting-price-list";
import { GET as openProduct, PUT as putProduct } from "../../app/api/admin/products/[id]/route";
import { POST as addPhoto } from "../../app/api/admin/photos/route";
import { GET as seePhoto } from "../../app/photos/[id]/route";
import type { EditableProduct } from "../../lib/server/products";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { cartTotals, formatMoney, priceFor, sizeOf } from "../../lib/shop";

const origin = "http://127.0.0.1:3000";
const password = randomBytes(12).toString("base64url");
let directory = "";
let ownerCookie = "";
let ownerId = "";

function request(path: string, body?: unknown, cookie = "", method = "POST") {
  return new Request(`${origin}${path}`, { method, headers: { Origin: origin, "Content-Type": "application/json", Cookie: `${VISITOR_COOKIE}=${issueVisitorToken()}; ${cookie}` }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const tokenOf = (response: Response) => new RegExp(`${CUSTOMER_COOKIE}=([^;]*)`).exec(response.headers.get("set-cookie") || "")?.[1];
const discount = (id: string, discountPercent: unknown, cookie = ownerCookie) => setDiscount(request(`/api/admin/customers/${id}`, { discountPercent }, cookie, "PATCH"), { params: Promise.resolve({ id }) });
async function register(name: string) {
  const id = addCustomer(getDatabase(), { name, email: `${name}@example.test` }, hashPassword(password));
  return { token: createCustomerSession(id), id };
}

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-shop-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "shop.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_PREVIEW: "true" });
  delete process.env.CATALOG_PATH;
  ownerId = upsertOwner("owner@example.test", randomBytes(24).toString("base64url")).id;
  ownerCookie = `${SESSION_COOKIE}=${createSession(ownerId)}`;
  savePriceList(readFileSync("tests/fixtures/price-list.csv", "utf8"), ownerId);
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("discounted prices round to whole cents and add up", () => {
  assert.deepEqual(priceFor(33662, 20), { listCents: 33662, priceCents: 26930, saveCents: 6732, percent: 20 });
  assert.equal(priceFor(33662, 0).saveCents, 0);
  assert.equal(formatMoney(26930), "$269.30");
  assert.deepEqual(cartTotals([{ price: priceFor(33662, 20), quantity: 3 }, { price: priceFor(1000, 20), quantity: 1 }]), { listCents: 101986, totalCents: 81590, saveCents: 20396, dealCents: 0, ownCents: 20396, unpriced: 0 });
  assert.deepEqual(cartTotals([{ price: null, quantity: 5 }, { price: priceFor(1000, 0), quantity: 2 }]), { listCents: 2000, totalCents: 2000, saveCents: 0, dealCents: 0, ownCents: 0, unpriced: 1 });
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

test("the public shop takes quotes without showing a sample or opening an account", async () => {
  const live = { SHOP_MODE: "quotes", SHOP_PREVIEW: "true", APP_ORIGIN: "https://thehomeimprovementdepot.com", NODE_ENV: "production", TRUST_PROXY: "true", TRUSTED_IP_HEADER: "cf-connecting-ip", DATA_ENCRYPTION_KEY: "a".repeat(64) };
  assert.equal(shopMode(live), "quotes");
  assert.equal(accountsEnabled(live), false);
  Object.assign(process.env, { SHOP_PREVIEW: "false", SHOP_MODE: "quotes" });
  try {
    const items = getShopItems();
    assert.equal(new Set(items.map(({ productId }) => productId)).size, 129, "every product stays in the shop");
    assert.deepEqual(items.filter(({ sample, price, stock }) => sample || price || stock), []);
    assert.deepEqual(items.filter(({ productId }) => productId === "cabinets-white-shaker").map(({ id }) => id), ["cabinets-white-shaker"], "sample sizes are left out");
    assert.equal((await signup(request("/api/account/signup", { name: "Nobody", email: "nobody@example.test", password }))).status, 404);
  } finally { process.env.SHOP_PREVIEW = "true"; delete process.env.SHOP_MODE; }
});

test("each customer gets the discount the store set for them", async () => {
  const first = await register("first");
  const second = await register("second");
  assert.equal(getSessionCustomer(first.token)?.discountPercent, 0);
  assert.equal((await discount(first.id, 20)).status, 200);
  assert.equal((await discount(second.id, 35)).status, 200);
  const priceOf = (token: string) => getShopItems(getSessionCustomer(token)!.discountPercent).find((item) => item.code === "HID-WS-SPB9")!.price!.priceCents;
  assert.equal(priceOf(first.token), 26930);
  assert.equal(priceOf(second.token), 21880);
  assert.equal(getShopItems().find((item) => item.price)!.price!.saveCents, 0);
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

const spice = "hid-ws-spb9", handle = "hardware-srz23-cabinet-handle";
const edit = (from: string, to: string) => { const csv = currentPriceListCsv(); assert.ok(csv.includes(from), from); return csv.replace(from, to); };
const upload = (csv: string, cookie = ownerCookie) => uploadList(request("/api/admin/price-list", { csv }, cookie, "PUT"));
const contact = { name: "Quote Person", email: "quote-person@example.test", phone: "", receive: "pickup", address: "", notes: "", website: "", consent: true };
function quote(body: Record<string, unknown>, token = "", key: string = randomBytes(16).toString("hex")) {
  const made = request("/api/quotes", { ...contact, ...body }, token && `${CUSTOMER_COOKIE}=${token}`);
  made.headers.set("Idempotency-Key", key);
  return sendQuote(made);
}
const savedQuote = (reference: string) => getInquiry((getDatabase().prepare("SELECT id FROM inquiries WHERE reference=?").get(reference) as { id: string }).id)!;

test("the starting price list is valid and covers every product", () => {
  const products = readSourceCatalog().products;
  const { rows, problems } = readPriceList(startingPriceList, new Set(products.map(({ id }) => id)));
  assert.deepEqual(problems, []);
  assert.equal(new Set(rows.map((row) => row.productId)).size, products.length);
  // Prices and stock may only be filled in on rows marked as samples until the store supplies real ones, as it has for countertops.
  const isTop = (row: { productId: string }) => row.productId.startsWith("countertops-");
  assert.ok(rows.every((row) => row.sample || isTop(row) || (row.listCents === null && row.stock === null)));
  // Flooring sizes come from the store's own website. Cabinet sizes are the standard sizes of the lines it sells.
  const sized = rows.filter((row) => row.size && !isTop(row));
  assert.ok(sized.every((row) => row.productId.startsWith("cabinets-") ? row.option && row.size!.cabinet : row.productId.startsWith("flooring-") && sizeOf(row.size!) === '9"W x 60"L'));
  assert.equal(sized.filter((row) => row.productId.startsWith("flooring-")).length, 17);
  assert.equal(new Set(sized.filter((row) => row.size!.cabinet).map((row) => row.productId)).size, 22);
  const items = getShopItems();
  assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
  assert.deepEqual(parseCsv('a,"b ""c"", d"\r\n"line\nbreak",\n'), [["a", 'b "c", d'], ["line\nbreak", ""]]);
});

test("uploading a price list changes the shop, and a mistake changes nothing", async () => {
  assert.equal((await upload(currentPriceListCsv(), "")).status, 401);
  assert.equal((await downloadList(request("/api/admin/price-list", undefined, "", "GET"))).status, 401);
  const before = currentPriceListCsv();
  for (const [from, to, message] of [
    [",336.62,", ",free,", /Row 12 needs a price/], [",336.62,", ",0,", /needs a price/], [",336.62,", ",3.999,", /needs a price/],
    [",in stock,", ",maybe,", /under stock/], [",in stock,,", ",in stock,2 weeks,", /wait time/], ["HID-WS-B15,", "HID-WS-B12,", /repeats the code/],
    ["cabinets-white-shaker,HID-WS-B12", "cabinets-whte-shaker,HID-WS-B12", /does not have/], ["product,code", "product,cod", /column names too: code/], ["drawer:1 door:1", "drawers", /drawing/],
    [`${handle},SRZ23,,,`, `${handle},SRZ23,,Base,`, /needs a type/], [`${handle},SRZ23,,,,`, `${handle},SRZ23,,,wide,`, /measurements in inches/],
  ] as [string, string, RegExp][]) {
    const response = await upload(edit(from, to));
    assert.equal(response.status, 422, to);
    assert.match((await response.json()).error, message);
  }
  assert.equal(currentPriceListCsv(), before);
  // Vendors reuse one code in every color, and sell some cabinets as a door and a box with a code each.
  const shared = 'W0930,"Wall Cabinet 9"" x 30""",Wall,9,,30,12,,,,,,';
  const vendor = edit("cabinets-gray-shaker,,,,,,,,,,,,,", `cabinets-gray-shaker,${shared}\ncabinets-gray-shaker,GS-B36-F + B36-B,"Base Cabinet 36""",Base,36,,34.5,24,,,,,,`).replace("cabinets-black-shaker,,,,,,,,,,,,,", `cabinets-black-shaker,${shared}`);
  assert.equal((await upload(vendor)).status, 200);
  assert.deepEqual(findShopItems(["cabinets-gray-shaker.w0930", "cabinets-black-shaker.w0930", "gs-b36-f-b36-b", "w0930"]).map(({ name, code }) => [name, code]), [
    ['Gray Shaker Wall Cabinet 9" x 30"', "W0930"], ['Black Shaker Wall Cabinet 9" x 30"', "W0930"], ['Gray Shaker Base Cabinet 36"', "GS-B36-F + B36-B"],
  ]);
  assert.equal((await upload(before)).status, 200);
  // As Excel saves it: a mark at the start, Windows line ends, and a price written with a dollar sign.
  const excel = `\uFEFF${edit(`${handle},SRZ23,,,,,,,,,,,,`, `${handle},SRZ23,,,,,,,,,"$1,012.50",Order Only,6 weeks,`).replaceAll("\n", "\r\n")}`;
  assert.equal((await upload(excel)).status, 200);
  const item = getShopItems(10).find(({ id }) => id === handle)!;
  assert.deepEqual([item.price?.listCents, item.price?.priceCents, item.stock, item.wait], [101250, 91125, "order-only", "6 weeks"]);
  const download = await downloadList(request("/api/admin/price-list", undefined, ownerCookie, "GET"));
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await download.arrayBuffer());
  // It comes back as it was uploaded, with the A floors' older codes written the way the store writes them now.
  assert.equal(text, excel.replace(/,A(00[1-6]),/g, ",A$1+,"));
  assert.equal(priceListSummary().withoutPrice, 126);
  assert.equal((await upload(before)).status, 200);
  assert.equal(getShopItems().find(({ id }) => id === handle)!.price, null);
});

const context = (id: string) => ({ params: Promise.resolve({ id }) });
async function openEditor(id: string): Promise<EditableProduct> { return (await (await openProduct(request(`/api/admin/products/${id}`, undefined, ownerCookie, "GET"), context(id))).json() as { product: EditableProduct }).product; }
function saveEditor({ id, name, description, images, published, rows, listId }: EditableProduct, cookie = ownerCookie) {
  return putProduct(request(`/api/admin/products/${id}`, { name, description, images, published, rows, listId }, cookie, "PUT"), context(id));
}
const itemOf = (id: string) => getShopItems().find((item) => item.id === id);

test("one product is edited on its own, and a mistake or an older page changes nothing", async () => {
  const id = handle, first = await openEditor(id);
  assert.equal((await saveEditor(first, "")).status, 401);
  assert.equal((await openProduct(request(`/api/admin/products/${id}`, undefined, "", "GET"), context(id))).status, 401);
  assert.equal((await addPhoto(request("/api/admin/photos", { data: "AAAA" }))).status, 401);
  const lists = priceListSummary().copies.length;
  assert.equal((await saveEditor(first)).status, 200);
  assert.equal(priceListSummary().copies.length, lists, "saving without a change adds no copy");

  assert.equal((await addPhoto(request("/api/admin/photos", { data: Buffer.from("<svg onload=alert(1)>").toString("base64") }, ownerCookie))).status, 422);
  const jpeg = Buffer.from("ffd8ffe000104a464946", "hex");
  const { path } = await (await addPhoto(request("/api/admin/photos", { data: jpeg.toString("base64") }, ownerCookie))).json() as { path: string };
  const photo = await seePhoto(request(path, undefined, "", "GET"), context(path.split("/").at(-1)!));
  assert.equal(photo.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), jpeg);
  assert.equal((await seePhoto(request("/photos/x", undefined, "", "GET"), context("x"))).status, 404);

  const edited = { ...first, name: "Slim Handle", description: "A slim handle, in black.", images: [path, ...first.images], rows: [{ ...first.rows[0], price: "14.25", stock: "in stock" }] };
  for (const [bad, message] of [
    [{ ...edited, name: " " }, /product name/], [{ ...edited, images: ["https://example.test/x.jpg"] }, /photos could not be found/], [{ ...edited, images: [] }, /at least one photo/],
    [{ ...edited, rows: [{ ...edited.rows[0], price: "cheap" }] }, /needs a price/], [{ ...edited, rows: [{ ...edited.rows[0], show: "no" }] }, /cannot be hidden here/],
  ] as [EditableProduct, RegExp][]) {
    const response = await saveEditor(bad);
    assert.equal(response.status, 422);
    assert.match((await response.json()).error, message);
  }
  assert.equal(itemOf(id)!.price, null);
  assert.equal((await saveEditor(edited)).status, 200);
  const item = itemOf(id)!;
  assert.deepEqual([item.name, item.image, item.price?.listCents, item.stock], ["Slim Handle", path, 1425, "in-stock"]);
  assert.match(priceListSummary().copies[0].note, /Edited Slim Handle/);
  assert.equal((await saveEditor(edited)).status, 409, "an editor opened before the last change cannot overwrite it");
  // Hidden from customers, then back to exactly how it was.
  assert.equal((await saveEditor({ ...await openEditor(id), published: false })).status, 200);
  assert.equal(itemOf(id), undefined);
  assert.equal((await saveEditor({ ...first, ...first.original, listId: priceListSummary().listId })).status, 200);
  assert.deepEqual({ ...await openEditor(id), listId: "" }, { ...first, listId: "" });
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM product_edits").get()!.n, 0);
});

test("an upload is explained first and can be undone, and hidden sizes stay hidden", async () => {
  const before = currentPriceListCsv(), start = priceListSummary();
  const patch = (body: unknown, cookie = ownerCookie) => changeList(request("/api/admin/price-list", body, cookie, "PATCH"));
  const next = edit("189.00,in stock,,yes", "199.00,in stock,,yes,no").replace("sample\n", "sample,show\n").replace(/\ncabinets-white-shaker,HID-WS-B15,.*/, "");
  const compare = (listId?: string) => compareList(request("/api/admin/price-list", { csv: next, listId }, ownerCookie));
  assert.equal((await compare("older-list")).status, 409);
  const { changes } = await (await compare(start.listId)).json();
  assert.deepEqual(changes, { added: [], removed: ['White Shaker Base Cabinet 15"'], changed: [{ name: 'White Shaker Base Cabinet 12"', changes: ["price: $189.00 to $199.00", "shown to customers: yes to no"] }] });
  assert.equal(currentPriceListCsv(), before, "comparing changes nothing");
  assert.equal((await upload(next)).status, 200);
  assert.equal(itemOf("hid-ws-b12"), undefined);
  assert.deepEqual(findShopItems(["hid-ws-b12"]), []);
  assert.equal((await patch({ showHidden: true }, "")).status, 401);
  assert.equal((await patch({ showHidden: true })).status, 200);
  assert.equal(itemOf("hid-ws-b12")!.hidden, true);
  assert.equal((await patch({ showHidden: false })).status, 200);
  assert.equal(itemOf("hid-ws-b12"), undefined);
  // When every size is hidden, the product takes the size a customer types, as if none were listed.
  const rows = (await openEditor("cabinets-white-shaker")).rows.map((row) => ({ ...row, show: "no" }));
  assert.equal((await saveEditor({ ...await openEditor("cabinets-white-shaker"), rows })).status, 200);
  assert.equal(getShopItems().filter((item) => item.productId === "cabinets-white-shaker").length, 1);
  assert.equal(findShopItems(["cabinets-white-shaker~w12"]).length, 1);
  assert.equal((await patch({ restore: start.listId, listId: start.listId })).status, 409);
  assert.equal((await patch({ restore: "missing", listId: priceListSummary().listId })).status, 404);
  assert.equal((await patch({ restore: start.listId, listId: priceListSummary().listId })).status, 200);
  assert.equal(currentPriceListCsv(), before);
  assert.match(priceListSummary().copies[0].note, /^Went back to the list from/);
});

test("an A floor's code reads the same, however a saved list writes it", async () => {
  const floor = "flooring-a001-luxury-vinyl-plank", before = currentPriceListCsv();
  // The code of another product can look just like it, and that one stays as it is.
  const written = (code: string) => before.replace(`${handle},SRZ23,`, `${handle},A101,`).replace(/^(flooring-a001-luxury-vinyl-plank),[^,]*,/m, `$1,${code},`);
  for (const code of ["A001", "a001", "A+001", "A001+"]) {
    assert.equal((await upload(written(code))).status, 200, code);
    const download = await (await downloadList(request("/api/admin/price-list", undefined, ownerCookie, "GET"))).text();
    assert.deepEqual([itemOf(floor)!.code, (await openEditor(floor)).rows[0].code, /^flooring-a001-[a-z-]+,([^,]*),/m.exec(download)![1]], ["A001+", "A001+", "A001+"], code);
    assert.deepEqual([itemOf(handle)!.code, (await openEditor(handle)).rows[0].code], ["A101", "A101"], code);
  }
  // A list with the older code says nothing new.
  const { changes } = await (await compareList(request("/api/admin/price-list", { csv: written("A+001") }, ownerCookie))).json();
  assert.deepEqual(changes, { added: [], removed: [], changed: [] });
  assert.equal((await upload(before)).status, 200);
});

test("a discount level sets the price of everyone on it, and one account can differ", async () => {
  const contractor = await register("contractor"), dealer = await register("dealer"), custom = await register("custom");
  const level = (body: unknown, cookie = ownerCookie) => putLevel(request("/api/admin/levels", body, cookie, "PUT"));
  assert.equal((await level({ name: "Contractor", percent: 10 }, `${CUSTOMER_COOKIE}=${dealer.token}`)).status, 401);
  assert.equal((await level({ name: "Contractor", percent: 10 })).status, 200);
  assert.equal((await level({ name: "Dealer", percent: 20 })).status, 200);
  assert.equal((await level({ name: "dealer", percent: 5 })).status, 409);
  assert.equal((await level({ name: "Too much", percent: 91 })).status, 422);
  const [ten, twenty] = listLevels();
  const assign = (id: string, body: unknown, cookie = ownerCookie) => setDiscount(request(`/api/admin/customers/${id}`, body, cookie, "PATCH"), { params: Promise.resolve({ id }) });
  assert.equal((await assign(contractor.id, { levelId: ten.id })).status, 200);
  assert.equal((await assign(dealer.id, { levelId: twenty.id })).status, 200);
  assert.equal((await assign(custom.id, { discountPercent: 33 })).status, 200);
  assert.equal((await assign(contractor.id, { levelId: twenty.id }, `${CUSTOMER_COOKIE}=${contractor.token}`)).status, 401);
  const cartOf = async (token: string) => (await readCart(request("/api/cart", { ids: [spice, handle, "gone"] }, token && `${CUSTOMER_COOKIE}=${token}`))).json();
  const priceIn = async (token: string) => (await cartOf(token)).items.find((item: { id: string }) => item.id === spice).price.priceCents;
  assert.deepEqual(await Promise.all(["", contractor.token, dealer.token, custom.token].map(priceIn)), [33662, 30296, 26930, 22554]);
  assert.equal((await cartOf(dealer.token)).items.length, 2);
  saveLevel({ id: twenty.id, name: "Dealer", percent: 25 }, ownerId);
  assert.deepEqual(await Promise.all([contractor.token, dealer.token, custom.token].map(priceIn)), [30296, 25247, 22554]);
  assert.throws(() => deleteLevel(twenty.id, ownerId), /still use this level/);
  assert.equal((await assign(dealer.id, { discountPercent: 0 })).status, 200);
  assert.equal(await priceIn(dealer.token), 33662);
  assert.equal((await removeLevel(request("/api/admin/levels", { id: twenty.id }, ownerCookie, "DELETE"))).status, 200);
});

test("a quote is priced on the server, saved once, and cannot be bent by the browser", async () => {
  const customer = await register("quoting");
  await discount(customer.id, 20);
  const items = { [spice]: 3, [handle]: 2 };
  assert.equal((await quote({ items, shownTotalCents: 1 }, customer.token)).status, 409);
  assert.equal((await quote({ items, shownTotalCents: 80790 })).status, 409, "a visitor cannot claim a customer's price");
  assert.equal((await quote({ items, shownTotalCents: 80790, discountPercent: 90 }, customer.token)).status, 422);
  assert.equal((await quote({ items: { gone: 1 }, shownTotalCents: 0 })).status, 409);
  for (const bad of [{ items: {} }, { items: { [spice]: 0 } }, { items: { [spice]: 1.5 } }, { items, email: "nope" }, { items, consent: false }, { items, receive: "delivery" }]) assert.equal((await quote({ shownTotalCents: 80790, ...bad }, customer.token)).status, 422, JSON.stringify(bad));
  const key = randomBytes(16).toString("hex");
  const first = await quote({ items, shownTotalCents: 80790 }, customer.token, key);
  assert.equal(first.status, 201);
  const { reference } = await first.json();
  const again = await quote({ items, shownTotalCents: 80790 }, customer.token, key);
  assert.equal(again.status, 200);
  assert.equal((await again.json()).reference, reference);
  const saved = savedQuote(reference);
  assert.deepEqual(saved.order!.lines.map(({ id, quantity, price }) => [id, quantity, price?.priceCents ?? null]), [[spice, 3, 26930], [handle, 2, null]]);
  assert.equal(saved.order!.discountPercent, 20);
  assert.deepEqual(saved.items.map(({ id, quantity }) => [id, quantity]).sort(), [[handle, 2], [spice, 3]]);
  // A later price change must not alter a quote that was already sent.
  await upload(edit(",336.62,", ",400.00,"));
  assert.equal(savedQuote(reference).order!.lines[0].price!.listCents, 33662);
  await upload(edit(",400.00,", ",336.62,"));
  const trapped = await quote({ items, shownTotalCents: 0, website: "spam" });
  assert.equal((await trapped.json()).reference, "HID-RECEIVED");
});

test("a product in several colors carries the chosen one, and colors it does not have are refused", () => {
  const handle = "hardware-srz25-cabinet-handle", [base] = findShopItems([handle]);
  const [gold] = findShopItems([`${base.id}~cgold`]);
  assert.equal(gold.name, "SRZ25 Cabinet Handle, gold");
  assert.deepEqual([gold.price, gold.stock], [base.price, base.stock], "a color does not change the price");
  assert.equal(findShopItems([`${base.id}~l5-cgold`])[0].name, 'SRZ25 Cabinet Handle, gold, requested size 5"L');
  for (const bad of [`${base.id}~cbronze`, `${base.id}~cgold-l5`, `${base.id}~cgold-cgold`, "cabinets-gray-shaker~cgray", "cabinets-gray-shaker~cblue"]) assert.deepEqual(findShopItems([bad]), [], bad);
});

test("a requested size reaches the quote without a price, and made-up ids are refused", async () => {
  const plain = "cabinets-gray-shaker";
  const id = `${plain}~w36-h34.5`;
  assert.deepEqual(findShopItems([plain, id, id], 20).map((item) => [item.id, item.name, item.price]), [
    [plain, "Gray Shaker", null], [id, 'Gray Shaker, requested size 36"W x 34-1/2"H', null],
  ]);
  // Wrong order, too fine, too large, repeated, unasked for, or for a product that has listed sizes.
  for (const bad of [`${plain}~h34.5-w36`, `${plain}~w36.3`, `${plain}~w301`, `${plain}~w036`, `${plain}~w36-w36`, `${plain}~w-5`, `${plain}~l20`, `${plain}~`, `${id}~d1`, "hid-ws-b12~w36", "cabinets-white-shaker~w36", "flooring-a001-luxury-vinyl-plank~w9", "gone~w36"]) assert.deepEqual(findShopItems([bad]), [], bad);
  // A sample price belongs to the product as listed, never to a size the store has not priced.
  const priced = getShopItems().find((item) => item.price && !item.option && !item.size)!;
  if (priced) assert.equal(findShopItems([`${priced.id}~${priced.category === "hardware" ? "l" : "w"}5`])[0].price, null);
  const response = await quote({ items: { [id]: 2 }, shownTotalCents: 0 });
  assert.equal(response.status, 201);
  const saved = savedQuote((await response.json() as { reference: string }).reference);
  assert.equal(saved.order!.lines[0].name, 'Gray Shaker, requested size 36"W x 34-1/2"H');
  assert.equal(saved.items[0].quantity, 2);
});

test("the order team and the customer each get one email, and tests never reach a customer", async () => {
  process.env.CUSTOMER_EMAILS = "true";
  const customer = await register("mailing");
  await discount(customer.id, 20);
  const mail = async (site: string) => {
    const messages: StaffEmail[] = [];
    const environment = { NOTIFICATION_PROVIDER: "cloudflare", NOTIFICATION_FROM: "alerts@example.test", NOTIFICATION_EMAIL: "orders@example.test", APP_ORIGIN: site, EMAIL: { send: async (message: StaffEmail) => { messages.push(message); } } };
    await runWithNotificationEnvironment(environment, () => processNotificationOutbox({ now: () => Date.now() + 1000 }));
    return messages;
  };
  await mail(origin);
  const send = async () => (await (await quote({ items: { [spice]: 3, [handle]: 2 }, shownTotalCents: 80790, notes: "PRIVATE NOTE", receive: "delivery", address: "1 Private Road" }, customer.token)).json()).reference as string;
  const reference = await send();
  const live = await mail("https://store.example.test");
  assert.deepEqual(live.map(({ to }) => to), ["orders@example.test", contact.email]);
  assert.match(live[0].subject, /^QUOTE REQUEST: 2 products, .+ \+ 1 more · HID-/);
  for (const { subject, text } of live) {
    assert.ok(subject.includes(reference));
    for (const part of ["3 x White Shaker Pull-Out Spice Base 9\" (HID-WS-SPB9)", "$269.30 each (list price $336.62), $807.90 together", "Order only, usually 2 to 3 weeks", "2 x SRZ23 Cabinet Handle\n", "Price requested", "List price: $1,009.86", "Discount (20%): -$201.96", "Total before tax and delivery: $807.90", "Not in this total: 1 product"]) assert.ok(text.includes(part), `${part}\n${text}`);
    assert.doesNotMatch(text, /PRIVATE NOTE|Private Road|quote-person/);
  }
  assert.match(live[0].text, /Customer: Quote Person/);
  assert.doesNotMatch(live[1].text, /Quote Person/);
  assert.equal(savedQuote(reference).confirmationState, "sent");
  assert.equal((await mail("https://store.example.test")).length, 0);
  await send();
  assert.deepEqual((await mail(origin)).map(({ to }) => to), ["orders@example.test", "orders@example.test"]);
});

test("a trade account keeps regular prices until the store approves it", async () => {
  const buyer = await register("trade-buyer"), nosy = await register("trade-nosy");
  const cookie = `${CUSTOMER_COOKIE}=${buyer.token}`, details = { company: "Valley Kitchens", kind: "Contractor", phone: "760 555 0100", license: "" };
  const ask = (body: object, as = cookie, key = randomBytes(16).toString("hex")) => { const sent = request("/api/account/trade", body, as); sent.headers.set("Idempotency-Key", key); return askTrade(sent); };
  const decline = (as: string) => setDiscount(request(`/api/admin/customers/${buyer.id}`, { decline: true }, as, "PATCH"), { params: Promise.resolve({ id: buyer.id }) });
  const me = () => getSessionCustomer(buyer.token)!;
  assert.equal((await ask(details, "")).status, 401);
  assert.equal((await ask({ ...details, discountPercent: 50 })).status, 422);
  assert.equal((await ask({ ...details, company: "" })).status, 422);
  assert.equal(me().trade, null);
  const key = randomBytes(16).toString("hex");
  assert.equal((await ask(details, cookie, key)).status, 201);
  assert.equal((await ask(details, cookie, key)).status, 201, "a repeated send counts once");
  assert.equal((await ask(details)).status, 409);
  assert.deepEqual([me().discountPercent, me().trade?.status, me().trade?.company], [0, "pending", "Valley Kitchens"]);
  assert.equal(listCustomers()[0].id, buyer.id, "waiting requests come first");
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM trade_requests WHERE encrypted_details LIKE '%Valley%'").get()!.n, 0);
  assert.notEqual((await decline(cookie)).status, 200);
  assert.equal((await decline(ownerCookie)).status, 200);
  assert.equal((await decline(ownerCookie)).status, 409);
  assert.equal(me().trade?.status, "declined");
  assert.equal((await ask(details)).status, 201);
  assert.equal((await discount(buyer.id, 0)).status, 200);
  assert.equal(me().trade?.status, "pending", "the regular price approves nothing");
  assert.equal((await discount(buyer.id, 15)).status, 200);
  assert.deepEqual([me().discountPercent, me().trade?.status], [15, "approved"]);
  assert.equal(getSessionCustomer(nosy.token)!.trade, null);
});

test("flooring boxes are rounded up from the square feet needed", async () => {
  const { boxesFor, squareFeetOf, coverNote } = await import("../../lib/shop");
  assert.deepEqual([boxesFor(250, 30.17), boxesFor(30.17, 30.17), boxesFor(30.18, 30.17), boxesFor(60.34, 30.17), boxesFor(0.5, 22.63), boxesFor(226.3, 22.63), boxesFor(226.31, 22.63)], [9, 1, 2, 2, 1, 10, 11]);
  assert.deepEqual([squareFeetOf(9, 30.17), squareFeetOf(3, 22.63), squareFeetOf(1, 30.17)], [271.53, 67.89, 30.17]);
  assert.equal(coverNote(1, 22.63), "1 box covers 22.63 sq ft");
  assert.equal(coverNote(9, 30.17), "9 boxes cover 271.53 sq ft");
});

test("square feet are read however they are typed, and never guessed from anything else", async () => {
  const { readSquareFeet } = await import("../../lib/shop");
  const all = { "250": 250, "60.34": 60.34, "1,500": 1500, "1,500.5": 1500.5, "12,000": 12000, " 1500 sq ft ": 1500, "1500sqft": 1500, "1,500 Sq. Ft.": 1500, "1500 SF": 1500, "1500 square feet": 1500, "1500 ft²": 1500, "1500 ft2": 1500, "1500 pies cuadrados": 1500, "1500 pies²": 1500, ".5": .5, "60,34": 60.34 };
  for (const [typed, feet] of Object.entries(all)) assert.equal(readSquareFeet(typed), feet, typed);
  // What is in the box while "1,500 sq ft" is still being typed.
  const halfway = { "1,": 1, "1,5": 1.5, "1,50": 1.5, "250.": 250, "1500 s": 1500, "1500 sq f": 1500 };
  for (const [typed, feet] of Object.entries(halfway)) assert.equal(readSquareFeet(typed), feet, typed);
  for (const typed of ["", " ", "0", "0.0", "-50", "12x14", "12 x 14", "12 14", "12 ft x 14 ft", "1,5000", "12,34,567", "1.2.3", "1500 m2", "250 sq yd", "20 boxes", "1e3", "about 1500", "250-300", "many", ".", ","]) assert.equal(readSquareFeet(typed), 0, typed);
});

test("only flooring is sold by the box", () => {
  const items = getShopItems();
  const floors = items.filter(({ category }) => category === "flooring");
  assert.equal(floors.length, 17);
  assert.deepEqual([...new Set(floors.map(({ boxSquareFeet }) => boxSquareFeet))].sort(), [22.63, 30.17]);
  assert.equal(floors.find(({ id }) => id === "flooring-a001-luxury-vinyl-plank")?.boxSquareFeet, 30.17);
  assert.deepEqual(floors.filter(({ id }) => id.startsWith("flooring-a")).map(({ code }) => code), ["A001+", "A002+", "A003+", "A004+", "A005+", "A006+"]);
  assert.equal(floors.find(({ id }) => id === "flooring-c001-luxury-vinyl-plank")?.code, "C001");
  assert.equal(floors.find(({ id }) => id === "flooring-k003-luxury-vinyl-plank")?.boxSquareFeet, 22.63);
  assert.deepEqual(items.filter(({ category, boxSquareFeet }) => category !== "flooring" && boxSquareFeet !== undefined), []);
});
