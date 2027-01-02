import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SWATCHES } from "../../components/swatches";
import type { Product } from "../types";
import { getVisibilityMap, NO_PHOTO, readOriginalCatalog, readSourceCatalog } from "./catalog";
import { getDatabase, transaction } from "./db";
import type { Database } from "./db";
import { ApiError } from "./errors";
import { imageType } from "./uploads";
import { COLUMNS, currentPriceListId, insertPriceList, parseCsv, priceListCells, replaceProductRows } from "./price-list";
import type { Cells, PriceListChanges } from "./price-list";

export type ProductRow = Omit<Cells, "product">;
export interface ProductText { name: string; description: string; images: string[] }
export interface EditableProduct extends ProductText { id: string; slug: string; category: string; published: boolean; original: ProductText; colors: string[]; style: string; added: boolean; rows: ProductRow[]; listId: string }

const DAY = 86_400_000;
export const MAX_PHOTO_BYTES = 1_500_000;
export const MAX_SHEET_BYTES = 1_000_000;
const SAVED_SHEETS = 10;
/** The colors the shop has a dot for. Any other color name is allowed too. */
export const KNOWN_COLORS = Object.keys(SWATCHES);
const PHOTO = /^\/photos\/([a-f0-9-]{36})$/;
const cell = z.string().trim().max(500);
const colorList = z.array(z.string().trim().min(1).max(40)).max(12, "Choose up to 12 colors.");
const nameText = z.string().trim().min(2, "Enter a product name.").max(120, "Use a product name of up to 120 characters.");
const descriptionText = z.string().trim().max(2000, "Use a description of up to 2000 characters.");
const styleText = z.string().trim().max(40, "Use a style name of up to 40 characters.");
const saved = z.object({
  name: nameText,
  description: descriptionText,
  images: z.array(z.string().max(300)).min(1, "Keep at least one photo.").max(12),
  published: z.boolean(),
  colors: colorList.optional(),
  style: styleText.optional(),
  rows: z.array(z.object(Object.fromEntries(COLUMNS.filter((name) => name !== "product").map((name) => [name, name === "deal" ? cell.default("") : cell])) as Record<keyof ProductRow, typeof cell>).strict()).max(1000),
  listId: z.string().max(60),
}).strict();
const created = z.object({ category: z.string().max(60), name: nameText, description: descriptionText.default(""), colors: colorList.default([]), style: styleText.default(""), copySizesFrom: z.string().max(200).default("") }).strict();

/** "white,  WHITE and gold" becomes the names the shop already uses, each once. */
export function tidyColors(colors: string[]): string[] {
  const seen = new Set<string>();
  return colors.map((color) => color.trim().replace(/\s+/g, " ")).filter(Boolean)
    .map((color) => KNOWN_COLORS.find((known) => known.toLowerCase() === color.toLowerCase()) ?? color[0].toUpperCase() + color.slice(1))
    .filter((color) => !seen.has(color.toLowerCase()) && Boolean(seen.add(color.toLowerCase())));
}

function findProduct(id: string) {
  const byId = ({ products }: ReturnType<typeof readSourceCatalog>) => products.find((product) => product.id === id);
  const product = byId(readSourceCatalog()), original = byId(readOriginalCatalog());
  if (!product || !original) throw new ApiError(404, "That product was not found.");
  return { product, original };
}
const withoutProduct = (row: Cells): ProductRow => Object.fromEntries(Object.entries(row).filter(([name]) => name !== "product")) as ProductRow;
const textOf = ({ name, description, images }: ProductText): ProductText => ({ name, description, images });
const isAdded = (id: string) => Boolean(getDatabase().prepare("SELECT 1 FROM added_products WHERE id=?").get(id));
const audit = (db: Database, ownerId: string, action: string, id: string, details: object, now: number) => db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, action, id, JSON.stringify(details), now);

export function getEditableProduct(id: string): EditableProduct {
  const { product, original } = findProduct(id);
  const rows = priceListCells().filter((row) => row.product === id).map(withoutProduct);
  return { id, slug: product.slug, category: product.categoryName, ...textOf(product), published: getVisibilityMap()[id] !== false, original: textOf(original), colors: product.colors ?? [], style: product.style ?? "", added: isAdded(id), rows, listId: currentPriceListId() };
}

export function setPublished(db: Database, id: string, published: boolean, ownerId: string): void {
  const now = Date.now();
  db.prepare("INSERT INTO product_visibility(product_id,published,updated_at) VALUES(?,?,?) ON CONFLICT(product_id) DO UPDATE SET published=excluded.published,updated_at=excluded.updated_at").run(id, published ? 1 : 0, now);
  audit(db, ownerId, "product.visibility", id, { published }, now);
}

interface Change { name: string; description: string; images: string[]; colors: string[]; style: string; published: boolean }
const changeOf = (product: Product, published: boolean): Change => ({ ...textOf(product), colors: product.colors ?? [], style: product.style ?? "", published });
/** Writes whatever differs from what the shop shows now. For use inside a transaction. */
function applyChange(db: Database, product: Product, original: Product, next: Change, ownerId: string, now: number): void {
  const id = product.id, same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
  if ((getVisibilityMap()[id] !== false) !== next.published) setPublished(db, id, next.published, ownerId);
  const text = textOf(next);
  if (!same(text, textOf(product))) {
    if (same(text, textOf(original))) db.prepare("DELETE FROM product_edits WHERE product_id=?").run(id);
    else db.prepare("INSERT INTO product_edits(product_id,name,description,images,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET name=excluded.name,description=excluded.description,images=excluded.images,updated_at=excluded.updated_at").run(id, text.name, text.description, JSON.stringify(text.images), now);
    audit(db, ownerId, "product.edited", id, { before: textOf(product), after: text }, now);
  }
  const details = { colors: next.colors, style: next.style }, before = { colors: product.colors ?? [], style: product.style ?? "" };
  if (!same(details, before)) {
    if (same(details, { colors: original.colors ?? [], style: original.style ?? "" })) db.prepare("DELETE FROM product_extras WHERE product_id=?").run(id);
    else db.prepare("INSERT INTO product_extras(product_id,colors,style,updated_at) VALUES(?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET colors=excluded.colors,style=excluded.style,updated_at=excluded.updated_at").run(id, JSON.stringify(details.colors), details.style, now);
    audit(db, ownerId, "product.edited", id, { before, after: details }, now);
  }
}

/** Saves everything about one product together, or nothing when any part has a mistake. */
export function saveProduct(id: string, input: unknown, ownerId: string): EditableProduct {
  const { product, original } = findProduct(id);
  const parsed = saved.safeParse(input);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  const { rows, listId, published, colors, style, ...typed } = parsed.data;
  // The stand-in picture leaves by itself once the product has a real photo.
  const text = { ...typed, images: typed.images.length > 1 ? typed.images.filter((path) => path !== NO_PHOTO) : typed.images };
  const photoExists = (path: string) => { const photo = PHOTO.exec(path)?.[1]; return photo && getDatabase().prepare("SELECT 1 FROM product_photos WHERE id=?").get(photo); };
  if (new Set(text.images).size !== text.images.length || !text.images.every((path) => original.images.includes(path) || photoExists(path))) throw new ApiError(422, "Nothing was changed. One of the photos could not be found. Add it again.");
  const list = replaceProductRows(id, rows, listId);
  transaction((db) => {
    if (currentPriceListId() !== listId) throw new ApiError(409, "The price list changed after you opened it. Reload this page and try again.");
    const now = Date.now();
    if (list) insertPriceList(db, list, ownerId, `Edited ${text.name}`);
    applyChange(db, product, original, { ...text, colors: colors ? tidyColors(colors) : product.colors ?? [], style: style ?? product.style ?? "", published }, ownerId, now);
    // Photos that no product uses are removed after a day, so one that was only just added is never lost.
    // The photos this save replaced stay until the next one, so it can be undone.
    const used = new Set((db.prepare("SELECT images FROM product_edits").all() as { images: string }[]).flatMap(({ images }) => JSON.parse(images) as string[]).concat(product.images));
    for (const { id: photo } of db.prepare("SELECT id FROM product_photos WHERE created_at<?").all(now - DAY) as { id: string }[]) if (!used.has(`/photos/${photo}`)) db.prepare("DELETE FROM product_photos WHERE id=?").run(photo);
  });
  return getEditableProduct(id);
}

const slugOf = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
/** For use inside a transaction. The address of a product never changes after this, so links to it keep working. */
function insertProduct(db: Database, input: { category: string; name: string; description: string; colors: string[]; style: string }, ownerId: string, now: number): string {
  const catalog = readSourceCatalog();
  if (!catalog.categories.some(({ slug }) => slug === input.category)) throw new ApiError(422, "Nothing was changed. Choose one of the collections.");
  if (catalog.products.some((product) => product.category === input.category && product.name.toLowerCase() === input.name.toLowerCase())) throw new ApiError(409, `Nothing was changed. This collection already has a product called ${input.name}.`);
  const start = `${input.category}-${slugOf(input.name)}`, taken = new Set(catalog.products.map(({ id }) => id));
  if (start.endsWith("-")) throw new ApiError(422, "Nothing was changed. Use letters or numbers in the product name.");
  let id = start;
  for (let count = 2; taken.has(id); count++) id = `${start}-${count}`;
  db.prepare("INSERT INTO added_products(id,category,name,description,images,created_at) VALUES(?,?,?,?,?,?)").run(id, input.category, input.name, input.description, "[]", now);
  if (input.colors.length || input.style) db.prepare("INSERT INTO product_extras(product_id,colors,style,updated_at) VALUES(?,?,?,?)").run(id, JSON.stringify(input.colors), input.style, now);
  audit(db, ownerId, "product.added", id, { name: input.name }, now);
  return id;
}

/** A new product. With `copySizesFrom` it starts with another product's sizes and codes, without their prices and stock. */
export function createProduct(input: unknown, ownerId: string): EditableProduct {
  const parsed = created.safeParse(input);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  const { copySizesFrom, ...details } = parsed.data;
  const copied = copySizesFrom ? priceListCells().filter((row) => row.product === copySizesFrom && row.option).map((row): ProductRow => ({ ...withoutProduct(row), price: "", stock: "", wait: "", sample: "", deal: "" })) : [];
  if (copySizesFrom && !copied.length) throw new ApiError(422, "Nothing was changed. The product you chose to copy has no sizes.");
  const id = transaction((db) => {
    const now = Date.now(), added = insertProduct(db, { ...details, colors: tidyColors(details.colors) }, ownerId, now);
    const list = copied.length ? replaceProductRows(added, copied, currentPriceListId()) : null;
    if (list) insertPriceList(db, list, ownerId, `Added ${details.name}`);
    return added;
  });
  return getEditableProduct(id);
}

/** For use inside a transaction. Takes the product's sizes out of the price list too. */
function deleteAdded(db: Database, id: string, name: string, ownerId: string, now: number): void {
  const list = replaceProductRows(id, [], currentPriceListId());
  if (list) insertPriceList(db, list, ownerId, `Removed ${name}`);
  for (const [table, column] of [["added_products", "id"], ["product_edits", "product_id"], ["product_extras", "product_id"], ["product_visibility", "product_id"]]) db.prepare(`DELETE FROM ${table} WHERE ${column}=?`).run(id);
  db.prepare("DELETE FROM shop_settings WHERE key=?").run(`stock-checked:${id}`);
  audit(db, ownerId, "product.removed", id, { name }, now);
}
/** Only for products the store added. The ones that came with the website can be hidden instead. */
export function removeProduct(id: string, ownerId: string): string {
  const { product } = findProduct(id);
  if (!isAdded(id)) throw new ApiError(422, "This product came with the website, so it can be hidden but not removed.");
  transaction((db) => deleteAdded(db, id, product.name, ownerId, Date.now()));
  return product.name;
}

export const SHEET_COLUMNS = ["product", "collection", "name", "description", "style", "colors", "show"] as const;
type SheetCells = Record<(typeof SHEET_COLUMNS)[number], string>;
export interface SheetUndo { note: string; savedAt: number }
const csvCell = (value: string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** Every product as one spreadsheet. Sizes, codes and prices are in the price list instead. */
export function productSheet(): string {
  const visibility = getVisibilityMap();
  const rows = readSourceCatalog().products.map((product): SheetCells => ({ product: product.id, collection: product.categoryName, name: product.name, description: product.description, style: product.style ?? "", colors: (product.colors ?? []).join(", "), show: visibility[product.id] === false ? "no" : "" }));
  return [SHEET_COLUMNS.join(","), ...rows.map((row) => SHEET_COLUMNS.map((name) => csvCell(row[name])).join(","))].join("\n") + "\n";
}

interface SheetPlan { updates: { product: Product; original: Product; next: Change }[]; creates: { category: string; name: string; description: string; colors: string[]; style: string; published: boolean }[] }
/** Reads a spreadsheet into the changes it asks for. A column that is left out keeps what the shop has. */
function readSheet(csv: string, skipUnknown = false): { plan: SheetPlan; problems: string[] } {
  if (Buffer.byteLength(csv) > MAX_SHEET_BYTES) throw new ApiError(413, "This spreadsheet is too large.");
  const [header = [], ...lines] = parseCsv(csv.replace(/^\uFEFF/, ""));
  const columns = header.map((name) => name.trim().toLowerCase()), has = (name: string) => columns.includes(name);
  const problems: string[] = [], plan: SheetPlan = { updates: [], creates: [] };
  for (const name of ["product", "collection", "name"]) if (!has(name)) problems.push(`The spreadsheet has no "${name}" column. Download the product list to see the columns.`);
  if (problems.length) return { plan, problems };
  const catalog = readSourceCatalog(), originals = new Map(readOriginalCatalog().products.map((product) => [product.id, product])), visibility = getVisibilityMap();
  const byId = new Map(catalog.products.map((product) => [product.id, product]));
  const seen = new Set<string>();
  lines.forEach((line, index) => {
    if (!line.some((value) => value.trim())) return;
    const cells = Object.fromEntries(SHEET_COLUMNS.map((name) => [name, (line[columns.indexOf(name)] ?? "").trim()])) as SheetCells;
    const problem = (text: string) => problems.push(`Row ${index + 2} ${text}`);
    const category = catalog.categories.find(({ slug, name }) => [slug, name.toLowerCase()].includes(cells.collection.toLowerCase()));
    // A new row that was already added once is the same product, so sending a file twice changes nothing.
    const known = cells.product ? byId.get(cells.product) : category && catalog.products.find((product) => product.category === category.slug && product.name.toLowerCase() === cells.name.toLowerCase());
    if (cells.product && !known && skipUnknown) return;
    if (cells.product && !known) return problem(`names a product the website does not have: "${cells.product.slice(0, 80)}". Leave the product cell empty to add a new product.`);
    if (!category) return problem(`needs one of these collections: ${catalog.categories.map(({ name }) => name).join(", ")}.`);
    if (known && known.category !== category.slug) return problem(`moves ${known.name} to another collection, which is not possible. Add it as a new product instead.`);
    const checked = z.object({ name: nameText, description: descriptionText, style: styleText, colors: colorList }).safeParse({ name: cells.name, description: cells.description, style: cells.style, colors: tidyColors(cells.colors.split(/[,;/]/)) });
    if (!checked.success) return problem(`has a mistake. ${checked.error.issues[0].message}`);
    if (!["", "yes", "no"].includes(cells.show.toLowerCase())) return problem('has a "show" that is not yes, no or empty.');
    const key = known?.id ?? `${category.slug} ${cells.name.toLowerCase()}`;
    if (seen.has(key)) return problem(`repeats ${cells.name}. Keep each product on one row.`);
    seen.add(key);
    const typed = { ...checked.data, published: cells.show.toLowerCase() !== "no" };
    if (!known) return void plan.creates.push({ category: category.slug, ...typed });
    const now = changeOf(known, visibility[known.id] !== false);
    plan.updates.push({ product: known, original: originals.get(known.id)!, next: { ...now, name: typed.name, description: has("description") ? typed.description : now.description, style: has("style") ? typed.style : now.style, colors: has("colors") ? typed.colors : now.colors, published: has("show") ? typed.published : now.published } });
  });
  if (!plan.updates.length && !plan.creates.length && !problems.length) problems.push("The spreadsheet has no products.");
  return { plan, problems };
}
function checkedSheet(csv: string): SheetPlan {
  const { plan, problems } = readSheet(csv);
  if (problems.length) throw new ApiError(422, `Nothing was changed. ${problems.slice(0, 5).join(" ")}${problems.length > 5 ? ` There are ${problems.length - 5} more.` : ""}`);
  return plan;
}
const SHEET_FIELDS: [string, (change: Change) => string][] = [["name", ({ name }) => name], ["description", ({ description }) => description], ["style", ({ style }) => style], ["colors", ({ colors }) => colors.join(", ")], ["shown to customers", ({ published }) => published ? "yes" : "no"]];
const short = (text: string) => text.length > 60 ? `${text.slice(0, 57)}…` : text;

/** What a product spreadsheet would change, for the store to read before saving it. */
export function compareProductSheet(csv: string): PriceListChanges {
  const { updates, creates } = checkedSheet(csv), visibility = getVisibilityMap();
  return {
    added: creates.map(({ name, category }) => `${name} in ${readSourceCatalog().categories.find(({ slug }) => slug === category)!.name}`), removed: [],
    changed: updates.flatMap(({ product, next }) => {
      const before = changeOf(product, visibility[product.id] !== false);
      const changes = SHEET_FIELDS.filter(([, read]) => read(before) !== read(next)).map(([name, read]) => `${name}: ${short(read(before)) || "empty"} to ${short(read(next)) || "empty"}`);
      return changes.length ? [{ name: product.name, changes }] : [];
    }),
  };
}

/** Saves a product spreadsheet. The products as they were are kept first, so the upload can be undone. */
export function saveProductSheet(csv: string, ownerId: string): { added: number; changed: number } {
  const plan = checkedSheet(csv), changed = compareProductSheet(csv).changed.length, before = productSheet();
  transaction((db) => {
    const now = Date.now();
    db.prepare("INSERT INTO product_sheets(id,csv,note,owner_id,created_at) VALUES(?,?,?,?,?)").run(randomUUID(), before, `${plan.creates.length} added, ${changed} changed`, ownerId, now);
    db.prepare("DELETE FROM product_sheets WHERE id NOT IN (SELECT id FROM product_sheets ORDER BY created_at DESC,id DESC LIMIT ?)").run(SAVED_SHEETS);
    for (const { product, original, next } of plan.updates) applyChange(db, product, original, next, ownerId, now);
    for (const { published, ...details } of plan.creates) { const id = insertProduct(db, details, ownerId, now); if (!published) setPublished(db, id, false, ownerId); }
    audit(db, ownerId, "products.sheet", "products", { added: plan.creates.length, changed }, now);
  });
  return { added: plan.creates.length, changed };
}
export function productSheetUndo(): SheetUndo | null {
  const row = getDatabase().prepare("SELECT note,created_at FROM product_sheets ORDER BY created_at DESC,id DESC LIMIT 1").get() as { note: string; created_at: number } | undefined;
  return row ? { note: row.note, savedAt: row.created_at } : null;
}
/** Puts names, descriptions, styles, colors and visibility back as they were before the last upload, and removes the products it added. */
export function undoProductSheet(ownerId: string): void {
  const row = getDatabase().prepare("SELECT id,csv FROM product_sheets ORDER BY created_at DESC,id DESC LIMIT 1").get() as { id: string; csv: string } | undefined;
  if (!row) throw new ApiError(404, "There is no upload to undo.");
  const kept = new Set(parseCsv(row.csv).slice(1).map(([id]) => id));
  const { plan } = readSheet(row.csv, true);
  transaction((db) => {
    const now = Date.now();
    for (const { product, original, next } of plan.updates) applyChange(db, product, original, next, ownerId, now);
    for (const { id, name } of readSourceCatalog().products) if (!kept.has(id) && isAdded(id)) deleteAdded(db, id, name, ownerId, now);
    db.prepare("DELETE FROM product_sheets WHERE id=?").run(row.id);
    audit(db, ownerId, "products.sheet-undone", "products", {}, now);
  });
}

export function savePhoto(data: string): string {
  const bytes = Buffer.from(data, "base64");
  const type = imageType(bytes);
  if (!type) throw new ApiError(422, "Choose a JPEG, PNG or WebP photo.");
  if (bytes.length > MAX_PHOTO_BYTES) throw new ApiError(413, "This photo is too large.");
  const id = randomUUID();
  getDatabase().prepare("INSERT INTO product_photos(id,type,bytes,created_at) VALUES(?,?,?,?)").run(id, type, bytes, Date.now());
  return `/photos/${id}`;
}
export function readPhoto(id: string): { type: string; bytes: Uint8Array<ArrayBuffer> } | null {
  const row = getDatabase().prepare("SELECT type,bytes FROM product_photos WHERE id=?").get(id) as { type: string; bytes: Uint8Array } | undefined;
  return row ? { type: row.type, bytes: new Uint8Array(row.bytes) } : null;
}
