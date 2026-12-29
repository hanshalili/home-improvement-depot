import { sizeOf } from './shop';
import type { ItemSize, ShopItem } from './shop';

/** Where the store has not listed sizes yet, a customer types the size they need. It travels inside the cart id, such as "cabinets-white-shaker~w36-h30", and so does a chosen color, such as "~cgold". */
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
  if (Object.keys(readRequestedId(item.id)?.measures ?? {}).length) return '';
  return item.size ? sizeOf(item.size) : asksForSize(item) ? 'Not sure yet' : '';
}

/** A product sold in several colors needs the customer to pick one. */
export const asksForColor = ({ colors }: Pick<ShopItem, 'colors'>): boolean => (colors?.length ?? 0) > 1;
export const colorKey = (color: string): string => color.toLowerCase().replaceAll(' ', '');
export const colorOf = ({ colors }: Pick<ShopItem, 'colors'>, key?: string): string | undefined => colors?.find((color) => colorKey(color) === key);

export function requestedId(productId: string, measures: Measures, color?: string): string {
  const parts = [...MEASURES.flatMap((name) => measures[name] ? [`${name[0]}${measures[name]}`] : []), ...(color ? [`c${color}`] : [])];
  return parts.length ? `${productId}~${parts.join('-')}` : productId;
}

/** Null unless the id is written exactly as `requestedId` writes it, so one choice can never appear as two products. */
export function readRequestedId(id: string): { productId: string; measures: Measures; color?: string } | null {
  const [productId, text, ...rest] = id.split('~');
  if (!text || rest.length) return null;
  const measures: Measures = {};
  let color: string | undefined;
  for (const part of text.split('-')) {
    if (/^c[a-z]{3,20}$/.test(part)) { color = part.slice(1); continue; }
    const name = MEASURES.find((measure) => measure[0] === part[0]);
    const value = Number(part.slice(1));
    if (!name || !validInches(value)) return null;
    measures[name] = value;
  }
  return requestedId(productId, measures, color) === id ? { productId, measures, color } : null;
}

/** The item as the customer asked for it. The store has to price a requested size, so that never shows the product's own price or stock. */
export function withRequest(item: ShopItem, measures: Measures, color?: string): ShopItem {
  const id = requestedId(item.id, measures, color);
  if (id === item.id) return item;
  const chosen = { ...item, id, name: color ? `${item.name}, ${colorOf(item, color)?.toLowerCase()}` : item.name, href: `${item.href.split('?')[0]}?size=${id}` };
  if (!Object.keys(measures).length) return chosen;
  const size: ItemSize = { width: null, length: null, height: null, depth: null, ...measures, cabinet: null };
  return { ...chosen, name: `${chosen.name}, requested size ${sizeOf(size)}`, size, details: [], price: null, stock: null, wait: '', sample: false, hidden: false };
}
