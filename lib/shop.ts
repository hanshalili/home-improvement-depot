/** Shared by the server, which decides prices, and the browser, which only shows them. */
export const SHOP_GROUPS = ['Base', 'Wall', 'Tall'] as const;
export type ShopGroup = (typeof SHOP_GROUPS)[number];
export type FrontRow = [kind: string, count: number];
export interface Price { listCents: number; priceCents: number; saveCents: number; percent: number }
export interface ShopItem {
  sku: string; slug: string; name: string; group: ShopGroup;
  /** Inches. */
  width: number; height: number; depth: number;
  front: FrontRow[]; details: string[]; image: string; lineName: string; price: Price;
}

export function priceFor(listCents: number, discountPercent: number): Price {
  const priceCents = Math.round(listCents * (100 - discountPercent) / 100);
  return { listCents, priceCents, saveCents: listCents - priceCents, percent: discountPercent };
}

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export function formatMoney(cents: number): string { return currency.format(cents / 100); }

const FRACTIONS: Record<string, string> = { '0.25': '-1/4', '0.5': '-1/2', '0.75': '-3/4' };
export function inches(value: number): string { return `${Math.floor(value)}${FRACTIONS[String(value % 1)] || ''}"`; }
export function sizeOf(item: Pick<ShopItem, 'width' | 'height' | 'depth'>): string {
  return `${inches(item.width)}W x ${inches(item.depth)}D x ${inches(item.height)}H`;
}

export function cartTotals(lines: { price: Price; quantity: number }[]) {
  const listCents = lines.reduce((sum, { price, quantity }) => sum + price.listCents * quantity, 0);
  const totalCents = lines.reduce((sum, { price, quantity }) => sum + price.priceCents * quantity, 0);
  return { listCents, totalCents, saveCents: listCents - totalCents };
}
