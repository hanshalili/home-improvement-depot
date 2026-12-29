import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Catalog, Product } from "../types";
import { getDatabase } from "./db";
import sourceCatalog from "../../data/catalog.json";

export function getVisibilityMap(): Record<string, boolean> {
  const rows = getDatabase().prepare("SELECT product_id,published FROM product_visibility").all() as {product_id:string;published:number}[];
  return Object.fromEntries(rows.map((row) => [row.product_id, row.published === 1]));
}

export function isProductPublished(id: string): boolean { return getVisibilityMap()[id] !== false; }

/** Shown for a product the store added before it has a photo of its own. */
export const NO_PHOTO = "/no-photo.svg";

function baseCatalog(): Catalog {
  if (process.env.CATALOG_PATH) {
    const file = resolve(/* turbopackIgnore: true */ process.env.CATALOG_PATH);
    return JSON.parse(readFileSync(/* turbopackIgnore: true */ file,"utf8")) as Catalog;
  }
  return sourceCatalog as Catalog;
}

/** The products as they were first entered: the ones from the store's old website, then the ones the store added in the dashboard. */
export function readOriginalCatalog(): Catalog {
  const catalog = baseCatalog();
  const rows = getDatabase().prepare("SELECT id,category,name,description,images FROM added_products ORDER BY created_at,id").all() as {id:string;category:string;name:string;description:string;images:string}[];
  if (!rows.length) return catalog;
  const names = new Map(catalog.categories.map(({ slug, name }) => [slug, name]));
  const added = rows.filter(({ category }) => names.has(category)).map(({ id, category, name, description, images }): Product => {
    const photos = JSON.parse(images) as string[];
    return { id, slug: id, name, category, categoryName: names.get(category)!, description, images: photos.length ? photos : [NO_PHOTO], specifications: [], sourceUrl: "" };
  });
  return { ...catalog, products: [...catalog.products, ...added] };
}

/** Every product, with the names, descriptions, photos, colors and style the store saved in the dashboard. */
export function readSourceCatalog(): Catalog {
  const catalog = readOriginalCatalog(), db = getDatabase();
  const rows = db.prepare("SELECT product_id,name,description,images FROM product_edits").all() as {product_id:string;name:string;description:string;images:string}[];
  const extras = db.prepare("SELECT product_id,colors,style FROM product_extras").all() as {product_id:string;colors:string;style:string}[];
  if (!rows.length && !extras.length) return catalog;
  const edits = new Map(rows.map(({ product_id, name, description, images }) => [product_id, { name, description, images: JSON.parse(images) as string[] }]));
  const details = new Map(extras.map(({ product_id, colors, style }) => { const list = JSON.parse(colors) as string[]; return [product_id, { colors: list.length ? list : undefined, style: style || undefined }]; }));
  return { ...catalog, products: catalog.products.map((product) => ({ ...product, ...edits.get(product.id), ...details.get(product.id) })) };
}

export function readPublishedProducts(): Product[] {
  const visibility = getVisibilityMap();
  return readSourceCatalog().products.filter((product) => visibility[product.id] !== false);
}
