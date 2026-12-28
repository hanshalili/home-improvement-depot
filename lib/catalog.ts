import 'server-only';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Catalog, Category, Product } from './types';
import { getVisibilityMap } from './server/catalog';

export function getCatalog(): Catalog {
  const catalog = JSON.parse(readFileSync(join(process.cwd(), 'data/catalog.json'), 'utf8')) as Catalog;
  const visibility = getVisibilityMap();
  return { ...catalog, products: catalog.products.filter((product) => visibility[product.id] !== false) };
}
export function getProducts(): Product[] { return getCatalog().products; }
export function getCategories(): Category[] { return getCatalog().categories; }
export function getProduct(slug: string): Product | undefined { return getProducts().find((product) => product.slug === slug); }
export function getCategory(slug: string): Category | undefined { return getCategories().find((category) => category.slug === slug); }
export function getCategoryProducts(slug: string): Product[] { return getProducts().filter((product) => product.category === slug); }
export function getSiteContent(): Record<string, unknown> {
  try { return JSON.parse(readFileSync(join(process.cwd(), 'data/site-content.json'), 'utf8')); } catch { return {}; }
}
