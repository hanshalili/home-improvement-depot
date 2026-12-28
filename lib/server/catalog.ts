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

/** The products as they came from the store's old website, before any change made in the dashboard. */
export function readOriginalCatalog(): Catalog {
  if (process.env.CATALOG_PATH) {
    const file = resolve(/* turbopackIgnore: true */ process.env.CATALOG_PATH);
    return JSON.parse(readFileSync(/* turbopackIgnore: true */ file,"utf8")) as Catalog;
  }
  return sourceCatalog as Catalog;
}

/** Every product, with the names, descriptions and photos the store saved in the dashboard. */
export function readSourceCatalog(): Catalog {
  const catalog = readOriginalCatalog();
  const rows = getDatabase().prepare("SELECT product_id,name,description,images FROM product_edits").all() as {product_id:string;name:string;description:string;images:string}[];
  if (!rows.length) return catalog;
  const edits = new Map(rows.map(({ product_id, name, description, images }) => [product_id, { name, description, images: JSON.parse(images) as string[] }]));
  return { ...catalog, products: catalog.products.map((product) => ({ ...product, ...edits.get(product.id) })) };
}

export function readPublishedProducts(): Product[] {
  const visibility = getVisibilityMap();
  return readSourceCatalog().products.filter((product) => visibility[product.id] !== false);
}
