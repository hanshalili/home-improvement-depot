import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getVisibilityMap, readOriginalCatalog, readSourceCatalog } from "./catalog";
import { getDatabase, transaction } from "./db";
import type { Database } from "./db";
import { ApiError } from "./errors";
import { COLUMNS, currentPriceListId, insertPriceList, priceListCells, replaceProductRows } from "./price-list";
import type { Cells } from "./price-list";

export type ProductRow = Omit<Cells, "product">;
export interface ProductText { name: string; description: string; images: string[] }
export interface EditableProduct extends ProductText { id: string; slug: string; category: string; published: boolean; original: ProductText; rows: ProductRow[]; listId: string }

const DAY = 86_400_000;
export const MAX_PHOTO_BYTES = 1_500_000;
const PHOTO = /^\/photos\/([a-f0-9-]{36})$/;
const cell = z.string().trim().max(500);
const saved = z.object({
  name: z.string().trim().min(2, "Enter a product name.").max(120),
  description: z.string().trim().min(2, "Enter a description.").max(2000),
  images: z.array(z.string().max(300)).min(1, "Keep at least one photo.").max(12),
  published: z.boolean(),
  rows: z.array(z.object(Object.fromEntries(COLUMNS.filter((name) => name !== "product").map((name) => [name, cell])) as Record<keyof ProductRow, typeof cell>).strict()).max(1000),
  listId: z.string().max(60),
}).strict();

function findProduct(id: string) {
  const byId = ({ products }: ReturnType<typeof readSourceCatalog>) => products.find((product) => product.id === id);
  const product = byId(readSourceCatalog()), original = byId(readOriginalCatalog());
  if (!product || !original) throw new ApiError(404, "That product was not found.");
  return { product, original };
}
const textOf = ({ name, description, images }: ProductText): ProductText => ({ name, description, images });

export function getEditableProduct(id: string): EditableProduct {
  const { product, original } = findProduct(id);
  const rows = priceListCells().filter((row) => row.product === id).map((row): ProductRow => Object.fromEntries(Object.entries(row).filter(([name]) => name !== "product")) as ProductRow);
  return { id, slug: product.slug, category: product.categoryName, ...textOf(product), published: getVisibilityMap()[id] !== false, original: textOf(original), rows, listId: currentPriceListId() };
}

export function setPublished(db: Database, id: string, published: boolean, ownerId: string): void {
  const now = Date.now();
  db.prepare("INSERT INTO product_visibility(product_id,published,updated_at) VALUES(?,?,?) ON CONFLICT(product_id) DO UPDATE SET published=excluded.published,updated_at=excluded.updated_at").run(id, published ? 1 : 0, now);
  db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "product.visibility", id, JSON.stringify({ published }), now);
}

/** Saves everything about one product together, or nothing when any part has a mistake. */
export function saveProduct(id: string, input: unknown, ownerId: string): EditableProduct {
  const { product, original } = findProduct(id);
  const parsed = saved.safeParse(input);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  const { rows, listId, published, ...text } = parsed.data;
  const photoExists = (path: string) => { const photo = PHOTO.exec(path)?.[1]; return photo && getDatabase().prepare("SELECT 1 FROM product_photos WHERE id=?").get(photo); };
  if (new Set(text.images).size !== text.images.length || !text.images.every((path) => original.images.includes(path) || photoExists(path))) throw new ApiError(422, "Nothing was changed. One of the photos could not be found. Add it again.");
  const list = replaceProductRows(id, rows, listId);
  const same = (one: ProductText, other: ProductText) => JSON.stringify(textOf(one)) === JSON.stringify(textOf(other));
  transaction((db) => {
    if (currentPriceListId() !== listId) throw new ApiError(409, "The price list changed after you opened it. Reload this page and try again.");
    const now = Date.now();
    if (list) insertPriceList(db, list, ownerId, `Edited ${text.name}`);
    if ((getVisibilityMap()[id] !== false) !== published) setPublished(db, id, published, ownerId);
    if (!same(text, product)) {
      if (same(text, original)) db.prepare("DELETE FROM product_edits WHERE product_id=?").run(id);
      else db.prepare("INSERT INTO product_edits(product_id,name,description,images,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET name=excluded.name,description=excluded.description,images=excluded.images,updated_at=excluded.updated_at").run(id, text.name, text.description, JSON.stringify(text.images), now);
      db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "product.edited", id, JSON.stringify({ before: textOf(product), after: text }), now);
    }
    // Photos that no product uses are removed after a day, so one that was only just added is never lost.
    const used = new Set((db.prepare("SELECT images FROM product_edits").all() as { images: string }[]).flatMap(({ images }) => JSON.parse(images) as string[]));
    for (const { id: photo } of db.prepare("SELECT id FROM product_photos WHERE created_at<?").all(now - DAY) as { id: string }[]) if (!used.has(`/photos/${photo}`)) db.prepare("DELETE FROM product_photos WHERE id=?").run(photo);
  });
  return getEditableProduct(id);
}

/** Trusts the file's own first bytes, never the name or type the browser gives. */
function photoType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
export function savePhoto(data: string): string {
  const bytes = Buffer.from(data, "base64");
  const type = photoType(bytes);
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
