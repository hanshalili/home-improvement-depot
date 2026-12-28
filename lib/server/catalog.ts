import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Catalog, Product } from "../types";
import { getDatabase } from "./db";

export function getVisibilityMap(): Record<string, boolean> {
  const rows = getDatabase().prepare("SELECT product_id,published FROM product_visibility").all() as {product_id:string;published:number}[];
  return Object.fromEntries(rows.map((row) => [row.product_id, row.published === 1]));
}

export function isProductPublished(id: string): boolean { return getVisibilityMap()[id] !== false; }

export function readSourceCatalog(): Catalog {
  const file = resolve(/* turbopackIgnore: true */ process.env.CATALOG_PATH || "data/catalog.json");
  return JSON.parse(readFileSync(/* turbopackIgnore: true */ file,"utf8")) as Catalog;
}

export function readPublishedProducts(): Product[] {
  const visibility = getVisibilityMap();
  return readSourceCatalog().products.filter((product) => visibility[product.id] !== false);
}
