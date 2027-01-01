import type { Price, Stock } from './shop';

/** Made for one kitchen, so the store checks the sizes before anyone pays. The store can change this list. */
export const CHECKED_FIRST = ['cabinets', 'countertops'];

/** Why a cart has to be a quote request, or null when it can be paid for right away. */
export function quoteReason(items: { category: string; price: Price | null; stock: Stock | null }[]): 'sizes' | 'price' | 'stock' | null {
  if (items.some(({ category }) => CHECKED_FIRST.includes(category))) return 'sizes';
  if (items.some(({ price }) => !price)) return 'price';
  return items.some(({ stock }) => !stock) ? 'stock' : null;
}

/** Delivery and tax as Shopify works them out. `deliveryCents` is null when it has no delivery to that ZIP code. */
export interface Estimate { deliveryCents: number | null; deliveryName: string; taxCents: number; totalCents: number }

/** The only addresses a customer is ever sent to for paying. */
export function isShopifyAddress(address: string): boolean {
  try { const { protocol, hostname, username } = new URL(address); return protocol === 'https:' && !username && (hostname === 'checkout.shopify.com' || /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(hostname)); }
  catch { return false; }
}
