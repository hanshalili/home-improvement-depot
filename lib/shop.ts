/** Shared by the server, which decides prices, and the browser, which only shows them. */
export const SHOP_GROUPS = ['Base', 'Wall', 'Tall', 'Vanity'] as const;
export type ShopGroup = (typeof SHOP_GROUPS)[number];
export const FRONT_KINDS = ['drawer', 'deep-drawer', 'panel', 'door', 'tall-door'] as const;
export type FrontRow = [kind: (typeof FRONT_KINDS)[number], count: number];
export const STOCK_LABELS = { 'in-stock': 'In stock', 'order-only': 'Order only', 'out-of-stock': 'Out of stock' } as const;
export type Stock = keyof typeof STOCK_LABELS;
/** `deal` is set when the store takes the percentage off for everyone, not for one customer. */
export interface Price { listCents: number; priceCents: number; saveCents: number; percent: number; deal?: true }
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
  href: string; image: string; size: ItemSize | null; colors?: string[]; details: string[];
  stock: Stock | null; wait: string; sample: boolean;
  /** True for a size the store has not agreed to sell. Only the preview ever shows one. */
  hidden: boolean;
  /** Null means the store has not set a price, so the customer asks for one. */
  price: Price | null;
  /** Flooring is sold by the box, and this is the square feet one box covers. The quantity counts boxes. */
  boxSquareFeet?: number;
  /** Its photo is a floor, a slab or a room, so it fills its frame. */
  fills?: boolean;
}
/** The part of one size that lists and filters need. */
export type SizeChoice = Pick<ShopItem, 'id' | 'code' | 'option' | 'size' | 'details' | 'stock' | 'wait' | 'sample' | 'price'>;
/** What a list shows. `id` is null when the customer has to choose a size first. */
export interface Offer { id: string | null; price: Price | null; from: boolean; stocks: Stock[]; wait: string }
export interface CartLine { item: ShopItem; quantity: number }

/** Whole boxes that cover the square feet needed, never fewer than one. A room of exactly two boxes needs two, not three. */
export const boxesFor = (squareFeet: number, box: number): number => Math.max(1, Math.ceil(Math.round(squareFeet / box * 1e6) / 1e6));
// "sq. ft." and its other spellings, without spaces and dots, in English and in Spanish.
const SQUARE_FEET = ['squarefeet', 'squarefoot', 'sqft', 'sqfeet', 'sf', 'ft2', 'ft²', 'feet2', 'feet²', 'piescuadrados', 'pies2', 'pies²'];
/** The square feet in what a customer typed, such as "1,500" or "1500 sq ft". 0 when it is not one plain number, such as "12x14", so the page can ask. */
export function readSquareFeet(text: string): number {
  const [, number, unit] = /^([\d.,]+)\s*(\D*[2²]?)$/.exec(text.trim().toLowerCase()) ?? [];
  // While someone is still typing the unit, the number already counts.
  if (!number || !SQUARE_FEET.some((spelling) => spelling.startsWith(unit.replace(/[\s.]/g, '')))) return 0;
  const plain = /^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(number) ? number.replaceAll(',', '') : number.replace(/^(\d+),(\d{0,2})$/, '$1.$2');
  return Number(plain) || 0;
}
/** The square feet a number of boxes covers, to the hundredth as on the box. */
export const squareFeetOf = (boxes: number, box: number): number => Math.round(boxes * box * 100) / 100;
/** For the quote and its emails, which the store reads in English. */
export const coverNote = (boxes: number, box: number): string => `${boxes} ${boxes === 1 ? 'box covers' : 'boxes cover'} ${squareFeetOf(boxes, box)} sq ft`;

/** A deal for everyone and a customer's own discount never add up. The larger one counts. */
export function priceFor(listCents: number, discountPercent: number, dealPercent = 0): Price {
  const deal = dealPercent > 0 && dealPercent >= discountPercent, percent = deal ? dealPercent : discountPercent;
  const priceCents = Math.round(listCents * (100 - percent) / 100);
  return { listCents, priceCents, saveCents: listCents - priceCents, percent, ...(deal ? { deal } : {}) };
}

/** "Wall Cabinet 12\" x 30\"" is a "Wall Cabinet", whatever its size. */
export const kindOf = ({ option }: Pick<ShopItem, 'option'>): string => option.replace(/\s*\d.*$/, '') || option;
/** A size with no name of its own, such as the 26" x 110" of a countertop. */
export const isPlainSize = ({ option }: Pick<ShopItem, 'option'>): boolean => /^\d/.test(option);
/** What the store calls its item numbers. */
export const codeLabel = (category: string): string => category === 'countertops' ? 'SKU' : 'Code';

export function offerOf(items: SizeChoice[]): Offer {
  // A product starts at the price of a size someone can buy.
  const sold = items.filter((item) => item.stock !== 'out-of-stock');
  const stocks = sold.map((item) => item.stock).filter((stock) => stock !== null);
  const priced = (sold.length ? sold : items).filter((item) => item.price).sort((left, right) => left.price!.priceCents - right.price!.priceCents);
  return {
    id: items.length === 1 ? items[0].id : null,
    price: priced[0]?.price ?? null,
    from: items.length > 1,
    stocks: !sold.length ? ['out-of-stock'] : stocks.length ? [...new Set([...stocks, ...(sold.length < items.length ? ['out-of-stock' as const] : [])])] : [],
    wait: items.length === 1 ? items[0].wait : '',
  };
}

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export function formatMoney(cents: number): string { return currency.format(cents / 100); }

/** Written as on a tape measure, down to sixteenths: 34.5 is 34-1/2". */
export function inches(value: number): string {
  let top = (value % 1) * 16, bottom = 16;
  if (!top || !Number.isInteger(top)) return `${value}"`;
  while (top % 2 === 0) { top /= 2; bottom /= 2; }
  return `${Math.floor(value)}-${top}/${bottom}"`;
}
export function sizeOf({ width, length = null, height, depth }: Omit<ItemSize, 'cabinet' | 'length'> & { length?: number | null }): string {
  return ([[width, 'W'], [length, 'L'], [depth, 'D'], [height, 'H']] as const).flatMap(([value, side]) => value ? [`${inches(value)}${side}`] : []).join(' x ');
}

/** Items without a price are counted, never guessed, so the total covers only the priced ones. */
export function cartTotals(lines: { price: Price | null; quantity: number }[]) {
  const listCents = lines.reduce((sum, { price, quantity }) => sum + (price?.listCents ?? 0) * quantity, 0);
  const totalCents = lines.reduce((sum, { price, quantity }) => sum + (price?.priceCents ?? 0) * quantity, 0);
  // What everyone saves, and what only this customer saves.
  const dealCents = lines.reduce((sum, { price, quantity }) => sum + (price?.deal ? price.saveCents : 0) * quantity, 0), saveCents = listCents - totalCents;
  return { listCents, totalCents, saveCents, dealCents, ownCents: saveCents - dealCents, unpriced: lines.filter(({ price }) => !price).length };
}
