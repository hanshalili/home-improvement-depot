import { sizeOf } from './shop';
import type { ItemSize, ShopItem } from './shop';

/** Where the store has not listed sizes yet, a customer types the size they need. It travels inside the cart id, such as "cabinets-white-shaker~w36-h30". */
export const MEASURES = ['width', 'length', 'depth', 'height'] as const;
export type Measure = (typeof MEASURES)[number];
export type Measures = Partial<Record<Measure, number>>;
export const MAX_INCHES = 300;

const ASKED: Record<string, Measure[]> = { countertops: ['length', 'depth'], flooring: ['width', 'length'], hardware: ['length'] };
export const measuresFor = (category: string): Measure[] => ASKED[category] ?? ['width', 'height', 'depth'];
/** Eighths of an inch are as fine as a tape measure needs. */
export const validInches = (value: number): boolean => value > 0 && value <= MAX_INCHES && Number.isInteger(value * 8);
/** Only a product with a single row and no size of its own takes a typed size. */
export const takesRequestedSize = (item: ShopItem): boolean => !item.option && !item.size;

/** Cabinets and countertops are made to a size, so the customer gives one or says they are not sure. */
export const asksForSize = ({ category }: Pick<ShopItem, 'category'>): boolean => category === 'cabinets' || category === 'countertops';
/** The size to show beside a product in the cart and the quote. A typed size is already part of the name. */
export function sizeNote(item: Pick<ShopItem, 'id' | 'size' | 'category'>): string {
  if (item.id.includes('~')) return '';
  return item.size ? sizeOf(item.size) : asksForSize(item) ? 'Not sure yet' : '';
}

export function requestedId(productId: string, measures: Measures): string {
  const parts = MEASURES.flatMap((name) => measures[name] ? [`${name[0]}${measures[name]}`] : []);
  return parts.length ? `${productId}~${parts.join('-')}` : productId;
}

/** Null unless the id is written exactly as `requestedId` writes it, so one size can never appear as two products. */
export function readRequestedId(id: string): { productId: string; measures: Measures } | null {
  const [productId, text, ...rest] = id.split('~');
  if (!text || rest.length) return null;
  const measures: Measures = {};
  for (const part of text.split('-')) {
    const name = MEASURES.find((measure) => measure[0] === part[0]);
    const value = Number(part.slice(1));
    if (!name || !validInches(value)) return null;
    measures[name] = value;
  }
  return requestedId(productId, measures) === id ? { productId, measures } : null;
}

/** The store has to price a requested size, so it never shows the product's own price or stock. */
export function withRequestedSize(item: ShopItem, measures: Measures): ShopItem {
  const id = requestedId(item.id, measures);
  if (id === item.id) return item;
  const size: ItemSize = { width: null, length: null, height: null, depth: null, ...measures, cabinet: null };
  return { ...item, id, name: `${item.name}, requested size ${sizeOf(size)}`, href: `${item.href}?size=${id}`, size, details: [], price: null, stock: null, wait: '', sample: false };
}
