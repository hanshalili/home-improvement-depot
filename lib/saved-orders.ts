import { MAX_CART_LINES, MAX_JOB } from './quote';
import { MAX_QUANTITY } from './stored-selection';
import type { Selection } from './stored-selection';

export const MAX_ORDERS = 40;
/** Only products and quantities are kept, never contact details. `reference` is there once the order was sent. */
export interface SavedOrder { id: string; name: string; items: Selection; at: number; reference?: string }

/** Reads what the browser kept, leaving out anything damaged. */
export function cleanOrders(value: unknown): SavedOrder[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): SavedOrder[] => {
    if (!entry || typeof entry !== 'object') return [];
    const { id, name, items, at, reference } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || typeof name !== 'string' || typeof at !== 'number' || !Number.isFinite(at) || !items || typeof items !== 'object' || Array.isArray(items)) return [];
    const kept = Object.entries(items).filter(([, quantity]) => Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_QUANTITY).slice(0, MAX_CART_LINES);
    return kept.length ? [{ id, name: name.slice(0, MAX_JOB), items: Object.fromEntries(kept), at, ...(typeof reference === 'string' ? { reference: reference.slice(0, 40) } : {}) }] : [];
  }).slice(0, MAX_ORDERS);
}
const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/** Newest first. A cart saved under a job name is replaced when that job is saved again or sent, while sent orders always stay. */
export function withOrder(orders: SavedOrder[], order: SavedOrder): SavedOrder[] {
  const others = orders.filter((one) => one.reference || !order.name || !same(one.name, order.name));
  return [order, ...others].slice(0, MAX_ORDERS);
}
/** The cart with a saved order added, or null when it would hold too many different products. */
export function cartWith(cart: Selection, items: Selection): Selection | null {
  const next = { ...cart };
  for (const [id, quantity] of Object.entries(items)) next[id] = Math.min(MAX_QUANTITY, (next[id] ?? 0) + quantity);
  return Object.keys(next).length > MAX_CART_LINES ? null : next;
}
