import { cartTotals, formatMoney, STOCK_LABELS } from './shop';
import type { Price, ShopItem, Stock } from './shop';

export const MAX_CART_LINES = 100;
export const RECEIVE_OPTIONS = { delivery: 'Delivery', pickup: 'Pick up at the showroom' } as const;
export type Receive = keyof typeof RECEIVE_OPTIONS;

/** A copy of what the customer saw, so later price changes never alter a quote that was already sent. */
export interface QuoteLine { id: string; code: string | null; name: string; size?: string; quantity: number; price: Price | null; stock: Stock | null; wait: string; sample: boolean }
export interface QuoteOrder { lines: QuoteLine[]; discountPercent: number; discountName: string; receive: Receive; address?: string }

export function availability({ stock, wait }: Pick<ShopItem, 'stock' | 'wait'>): string {
  if (!stock) return 'Ask about availability';
  return `${STOCK_LABELS[stock]}${wait ? `, usually ${wait}` : ''}`;
}

export function unpricedNote(count: number): string {
  return count ? `${count} ${count === 1 ? 'product has' : 'products have'} no price yet. We will include ${count === 1 ? 'it' : 'them'} in your quote.` : '';
}

/** Plain text for emails. */
export function orderText(order: QuoteOrder): string {
  const totals = cartTotals(order.lines);
  const lines = order.lines.map(({ name, code, size, quantity, price, sample, ...item }) => [
    `${quantity} x ${name}${code ? ` (${code})` : ''}`,
    ...(size ? [`   Size: ${size}`] : []),
    price ? `   ${formatMoney(price.priceCents)} each${price.saveCents ? ` (regular price ${formatMoney(price.listCents)})` : ''}, ${formatMoney(price.priceCents * quantity)} together${sample ? ' [SAMPLE PRICE]' : ''}` : '   Price requested',
    `   ${availability(item)}`,
  ].join('\n'));
  const sums = [
    totals.saveCents > 0 && `Regular price: ${formatMoney(totals.listCents)}`,
    totals.saveCents > 0 && `Discount (${order.discountName ? `${order.discountName}, ` : ''}${order.discountPercent}%): -${formatMoney(totals.saveCents)}`,
    `Total before tax and delivery: ${totals.unpriced === order.lines.length ? 'to be quoted' : formatMoney(totals.totalCents)}`,
    totals.unpriced > 0 && totals.unpriced < order.lines.length && `Not in this total: ${totals.unpriced} ${totals.unpriced === 1 ? 'product' : 'products'} waiting for a price`,
  ].filter(Boolean);
  return [...lines, '', ...sums, '', RECEIVE_OPTIONS[order.receive]].join('\n');
}
