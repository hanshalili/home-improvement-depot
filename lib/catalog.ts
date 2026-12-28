import 'server-only';
import type { Catalog, Category, Product } from './types';
import { getVisibilityMap, readSourceCatalog } from './server/catalog';
import siteContent from '../data/site-content.json';

export function getCatalog(): Catalog {
  const catalog = readSourceCatalog();
  const visibility = getVisibilityMap();
  return { ...catalog, products: catalog.products.filter((product) => visibility[product.id] !== false) };
}
export function getProducts(): Product[] { return getCatalog().products; }
export function getCategories(): Category[] { return getCatalog().categories; }
export function getProduct(slug: string): Product | undefined { return getProducts().find((product) => product.slug === slug); }
export function getCategory(slug: string): Category | undefined { return getCategories().find((category) => category.slug === slug); }
export function getCategoryProducts(slug: string): Product[] { return getProducts().filter((product) => product.category === slug); }
export function getSiteContent(): Record<string, unknown> {
  return siteContent;
}
