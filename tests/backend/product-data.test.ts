import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { DELETE as deleteRoute } from "../../app/api/admin/products/[id]/route";
import { POST as postProduct } from "../../app/api/admin/products/route";
import { DELETE as undoRoute, GET as getSheet, POST as checkSheet, PUT as putSheet } from "../../app/api/admin/products/sheet/route";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { getVisibilityMap, NO_PHOTO, readSourceCatalog } from "../../lib/server/catalog";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { priceListCells, priceListSummary } from "../../lib/server/price-list";
import { createProduct, getEditableProduct, productSheet, productSheetUndo, savePhoto, saveProduct, tidyColors } from "../../lib/server/products";
import { getShopItems } from "../../lib/server/shop";

const origin = "http://127.0.0.1:3000", shaker = "cabinets-gray-shaker";
let directory = "", ownerId = "", cookie = "";
const call = (method: string, path: string, body?: unknown, as = cookie) => new Request(`${origin}/api/admin/${path}`, { method, headers: { Origin: origin, Cookie: as, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const find = (id: string) => readSourceCatalog().products.find((product) => product.id === id);
const context = (id: string) => ({ params: Promise.resolve({ id }) });

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-products-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "products.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_MODE: "quotes", SHOP_PREVIEW: "false" });
  ownerId = upsertOwner("owner@example.test", randomBytes(12).toString("base64url")).id;
  cookie = `${SESSION_COOKIE}=${createSession(ownerId)}`;
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("color names are tidied to the ones the shop already uses", () => {
  assert.deepEqual(tidyColors([" white ", "WHITE", "white and Gold", "espresso", ""]), ["White", "White and gold", "Espresso"]);
});

test("the store adds a product with colors, gives it sizes, and the shop shows it everywhere", async () => {
  const count = readSourceCatalog().products.length;
  assert.equal((await postProduct(call("POST", "products", { category: "countertops", name: "Sample Quartz" }, ""))).status, 401);
  assert.equal((await postProduct(call("POST", "products", { category: "nowhere", name: "Sample Quartz" }))).status, 422);
  const response = await postProduct(call("POST", "products", { category: "countertops", name: "Sample Quartz", colors: ["white", "Gray"], style: "" }));
  assert.equal(response.status, 201);
  const { id } = await response.json() as { id: string };
  assert.equal(id, "countertops-sample-quartz");
  assert.equal(readSourceCatalog().products.length, count + 1);
  const product = find(id)!;
  assert.deepEqual([product.slug, product.categoryName, product.description, product.images, product.colors], [id, "Countertops", "", [NO_PHOTO], ["White", "Gray"]]);
  assert.equal((await postProduct(call("POST", "products", { category: "countertops", name: "sample quartz" }))).status, 409);

  // Sizes go in the same way as for any other product, and reach the cart's list of things to buy.
  const editable = getEditableProduct(id);
  assert.equal(editable.added, true);
  const row = { code: "SQ-108", option: "108 x 26", type: "", width: "26", length: "108", height: "", depth: "", details: "", drawing: "", price: "", stock: "", wait: "", sample: "", show: "" };
  saveProduct(id, { name: editable.name, description: "A quartz slab.", images: editable.images, published: true, colors: ["White"], style: "Quartz", rows: [row, { ...row, code: "SQ-120", option: "120 x 26", length: "120" }], listId: editable.listId }, ownerId);
  assert.deepEqual([find(id)!.colors, find(id)!.style, find(id)!.description], [["White"], "Quartz", "A quartz slab."]);
  assert.deepEqual(getShopItems().filter((item) => item.productId === id).map(({ code, size }) => `${code} ${size?.length}`), ["SQ-108 108", "SQ-120 120"]);

  // Colors can be taken away again, also from a product that came with the website.
  const before = getEditableProduct(shaker);
  saveProduct(shaker, { name: before.name, description: before.description, images: before.images, published: true, colors: [], style: before.style, rows: before.rows, listId: getEditableProduct(shaker).listId }, ownerId);
  assert.equal(find(shaker)!.colors, undefined);
  saveProduct(shaker, { name: before.name, description: before.description, images: before.images, published: true, colors: before.colors, style: before.style, rows: before.rows, listId: getEditableProduct(shaker).listId }, ownerId);
  assert.deepEqual(find(shaker)!.colors, before.colors);

  // Removing takes its sizes out of the price list too. A product that came with the website can only be hidden.
  assert.equal((await deleteRoute(call("DELETE", `products/${shaker}`), context(shaker))).status, 422);
  assert.equal((await deleteRoute(call("DELETE", `products/${id}`), context(id))).status, 200);
  assert.equal(find(id), undefined);
  assert.equal(priceListCells().some((cells) => cells.product === id), false);
  assert.equal(readSourceCatalog().products.length, count);
});

test("a new cabinet color can start with the sizes of another one, without its prices", () => {
  const sizes = priceListCells().filter((cells) => cells.product === shaker && cells.option).length;
  assert.ok(sizes > 10);
  const product = createProduct({ category: "cabinets", name: "Sample Navy Shaker", colors: ["Blue"], style: "Shaker", copySizesFrom: shaker }, ownerId);
  assert.equal(product.rows.length, sizes);
  assert.ok(product.rows.every(({ price, stock, sample, code }) => !price && !stock && !sample && code));
  assert.throws(() => createProduct({ category: "cabinets", name: "Sample Empty", copySizesFrom: "hardware-srz25-cabinet-handle" }, ownerId), /no sizes/);
  assert.equal(find("cabinets-sample-empty"), undefined);
});

test("a spreadsheet adds and changes many products at once, shows it first, refuses mistakes, and can be undone", async () => {
  const bytes = Buffer.from(await (await getSheet(call("GET", "products/sheet"))).arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "Excel needs this mark to read accents");
  const sheet = bytes.toString("utf8");
  assert.ok(sheet.startsWith("\uFEFFproduct,collection,name,description,style,colors,show\n"));
  assert.equal(sheet.replace("\uFEFF", ""), productSheet());
  const same = await (await checkSheet(call("POST", "products/sheet", { csv: sheet }))).json() as { changes: { added: string[]; changed: object[] } };
  assert.deepEqual([same.changes.added, same.changes.changed], [[], []]);

  const upload = ["product,collection,name,description,style,colors,show", `${shaker},Cabinets,Gray Shaker,"Warm gray, in a shaker door.",Shaker,"gray, white",`, ",Countertops,Sample Marble,,,White,", ",hardware,Sample Pull,Brushed pull.,,\"black; gold\",no"].join("\n");
  const bad = await checkSheet(call("POST", "products/sheet", { csv: `${upload}\nnot-a-product,Cabinets,Thing,,,,\n,Garden,Sample Fern,,,,` }));
  assert.equal(bad.status, 422);
  assert.match((await bad.json() as { error: string }).error, /^Nothing was changed\. Row 5 names a product the website does not have.*Row 6 needs one of these collections: Cabinets, Countertops/);
  const preview = await (await checkSheet(call("POST", "products/sheet", { csv: upload }))).json() as { changes: { added: string[]; changed: { name: string; changes: string[] }[] } };
  assert.deepEqual(preview.changes.added, ["Sample Marble in Countertops", "Sample Pull in Handles & Hardware"]);
  assert.equal(preview.changes.changed.length, 1);
  assert.match(preview.changes.changed[0].changes.join("|"), /description: .* to Warm gray, in a shaker door\.\|colors: Gray to Gray, White/);
  assert.equal(find("countertops-sample-marble"), undefined, "checking changes nothing");

  const lists = priceListSummary().copies.length;
  assert.equal((await putSheet(call("PUT", "products/sheet", { csv: upload }))).status, 200);
  assert.deepEqual(find(shaker)!.colors, ["Gray", "White"]);
  assert.deepEqual(find("hardware-sample-pull")!.colors, ["Black", "Gold"]);
  assert.equal(getVisibilityMap()["hardware-sample-pull"], false);
  assert.equal(find("countertops-sample-marble")!.name, "Sample Marble");
  assert.equal(priceListSummary().copies.length, lists, "the price list is left alone");
  // Sending the same file again adds nothing twice.
  const again = await (await checkSheet(call("POST", "products/sheet", { csv: upload }))).json() as { changes: { added: string[]; changed: object[] } };
  assert.deepEqual([again.changes.added, again.changes.changed], [[], []]);

  assert.match(productSheetUndo()!.note, /2 added, 1 changed/);
  assert.equal((await undoRoute(call("DELETE", "products/sheet"))).status, 200);
  assert.deepEqual(find(shaker)!.colors, ["Gray"]);
  assert.equal(find("countertops-sample-marble"), undefined);
  assert.equal(find("hardware-sample-pull"), undefined);
  assert.equal(find("cabinets-sample-navy-shaker")!.name, "Sample Navy Shaker", "a product added before the upload stays");
  assert.equal(productSheetUndo(), null);
  assert.equal((await undoRoute(call("DELETE", "products/sheet"))).status, 404);
});

test("a photo that was replaced long after it was added can be put back, and goes away after the next save", () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const factsOf = ({ name, description, images, published, colors, style, rows, listId }: ReturnType<typeof getEditableProduct>) => ({ name, description, images, published, colors, style, rows, listId });
  const exists = (path: string) => Boolean(getDatabase().prepare("SELECT 1 FROM product_photos WHERE id=?").get(path.split("/").at(-1)!));
  const start = factsOf(getEditableProduct(shaker)), old = savePhoto(png), fresh = savePhoto(png);
  saveProduct(shaker, { ...start, images: [old] }, ownerId);
  getDatabase().prepare("UPDATE product_photos SET created_at=0 WHERE id=?").run(old.split("/").at(-1)!);
  saveProduct(shaker, { ...start, images: [fresh] }, ownerId);
  assert.deepEqual(saveProduct(shaker, { ...start, images: [old] }, ownerId).images, [old]);
  saveProduct(shaker, start, ownerId);
  assert.equal(exists(old), true);
  saveProduct(shaker, start, ownerId);
  assert.equal(exists(old), false);
});
