/** Shared by the server, which decides prices, and the browser, which only shows them. */
export const SHOP_GROUPS = ['Base', 'Wall', 'Tall', 'Vanity'] as const;
export type ShopGroup = (typeof SHOP_GROUPS)[number];
export const FRONT_KINDS = ['drawer', 'deep-drawer', 'panel', 'door', 'tall-door'] as const;
export type FrontRow = [kind: (typeof FRONT_KINDS)[number], count: number];
export const STOCK_LABELS = { 'in-stock': 'In stock', 'order-only': 'Order only' } as const;
export type Stock = keyof typeof STOCK_LABELS;
export interface Price { listCents: number; priceCents: number; saveCents: number; percent: number }
/** Inches. Any product can have the measurements the store knows. */
export interface ItemSize { width: number | null; length: number | null; height: number | null; depth: number | null; cabinet: { group: ShopGroup; front: FrontRow[] } | null }
/** A cabinet the website can draw, because the store said how its front looks. */
export interface CabinetSize { group: ShopGroup; width: number; height: number; depth: number; front: FrontRow[] }
export function cabinetOf(size: ItemSize | null | undefined): CabinetSize | null {
  if (!size?.cabinet?.front.length || !size.width || !size.height || !size.depth) return null;
  return { width: size.width, height: size.height, depth: size.depth, ...size.cabinet };
}
export interface ShopItem {
  id: string; code: string | null; name: string; option: string; productId: string; productName: string; category: string; categoryName: string;
  href: string; image: string; size: ItemSize | null; details: string[];
  stock: Stock | null; wait: string; sample: boolean;
  /** True for a size the store has not agreed to sell. Only the preview ever shows one. */
  hidden: boolean;
  /** Null means the store has not set a price, so the customer asks for one. */
  price: Price | null;
}
/** The part of one size that lists and filters need. */
export type SizeChoice = Pick<ShopItem, 'id' | 'code' | 'option' | 'size' | 'details' | 'stock' | 'wait' | 'sample' | 'price'>;
/** What a list shows. `id` is null when the customer has to choose a size first. */
export interface Offer { id: string | null; price: Price | null; from: boolean; stocks: Stock[]; wait: string }
export interface CartLine { item: ShopItem; quantity: number }

export function priceFor(listCents: number, discountPercent: number): Price {
  const priceCents = Math.round(listCents * (100 - discountPercent) / 100);
  return { listCents, priceCents, saveCents: listCents - priceCents, percent: discountPercent };
}

/** "Wall Cabinet 12\" x 30\"" is a "Wall Cabinet", whatever its size. */
export const kindOf = ({ option }: Pick<ShopItem, 'option'>): string => option.replace(/\s*\d.*$/, '') || option;

export function offerOf(items: SizeChoice[]): Offer {
  const priced = items.filter((item) => item.price).sort((left, right) => left.price!.priceCents - right.price!.priceCents);
  return {
    id: items.length === 1 ? items[0].id : null,
    price: priced[0]?.price ?? null,
    from: items.length > 1,
    stocks: [...new Set(items.map((item) => item.stock).filter((stock) => stock !== null))],
    wait: items.length === 1 ? items[0].wait : '',
  };
}

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export function formatMoney(cents: number): string { return currency.format(cents / 100); }

const FRACTIONS: Record<string, string> = { '0.25': '-1/4', '0.5': '-1/2', '0.75': '-3/4' };
export function inches(value: number): string {
  const fraction = FRACTIONS[String(value % 1)];
  return fraction ? `${Math.floor(value)}${fraction}"` : `${value}"`;
}
export function sizeOf({ width, length = null, height, depth }: Omit<ItemSize, 'cabinet' | 'length'> & { length?: number | null }): string {
  return ([[width, 'W'], [length, 'L'], [depth, 'D'], [height, 'H']] as const).flatMap(([value, side]) => value ? [`${inches(value)}${side}`] : []).join(' x ');
}

/** Items without a price are counted, never guessed, so the total covers only the priced ones. */
export function cartTotals(lines: { price: Price | null; quantity: number }[]) {
  const listCents = lines.reduce((sum, { price, quantity }) => sum + (price?.listCents ?? 0) * quantity, 0);
  const totalCents = lines.reduce((sum, { price, quantity }) => sum + (price?.priceCents ?? 0) * quantity, 0);
  return { listCents, totalCents, saveCents: listCents - totalCents, unpriced: lines.filter(({ price }) => !price).length };
}
