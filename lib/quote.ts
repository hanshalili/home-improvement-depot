import { cartTotals, formatMoney, STOCK_LABELS } from './shop';
import type { Price, ShopItem, Stock } from './shop';
import { translate } from './i18n';
import type { Translate } from './i18n';

export const MAX_CART_LINES = 100;
export const MAX_JOB = 80;
export const RECEIVE_OPTIONS = { delivery: 'Delivery', pickup: 'Pick up at the showroom' } as const;
export type Receive = keyof typeof RECEIVE_OPTIONS;

const same: Translate = (text, values) => translate('en', text, values);
/** Small parts that are often forgotten. The website does not sell them, so the store adds the ones a customer ticks to the quote. */
export const EXTRAS = ['Fillers', 'Toe kick', 'End panels', 'Crown molding', 'Cabinet handles'] as const;
export type Extra = (typeof EXTRAS)[number];
export function extrasFor(items: Pick<ShopItem, 'category'>[]): Extra[] {
  const has = (category: string) => items.some((item) => item.category === category);
  return has('cabinets') ? EXTRAS.filter((extra) => extra !== 'Cabinet handles' || !has('hardware')) : [];
}
/** Things in a cart that are sometimes a mistake. They are asked about, never blocked. */
export function orderQuestions(items: Pick<ShopItem, 'category' | 'productId' | 'productName' | 'option'>[], t: Translate = same): string[] {
  const cabinets = items.filter(({ category }) => category === 'cabinets');
  const colors = [...new Set(cabinets.map(({ productName }) => productName))];
  const sizeless = [...new Set(cabinets.filter(({ option }) => !option).map(({ productName }) => productName))];
  return [
    ...(colors.length > 1 ? [t('Your cabinets are in {count} colors: {names}. Is that what you want?', { count: colors.length, names: colors.join(', ') })] : []),
    ...sizeless.map((name) => t('{name} has no size yet. Please add the size you need in the notes.', { name })),
  ];
}

/** A copy of what the customer saw, so later price changes never alter a quote that was already sent. */
export interface QuoteLine { id: string; code: string | null; name: string; size?: string; quantity: number; price: Price | null; stock: Stock | null; wait: string; sample: boolean }
export interface QuoteOrder { lines: QuoteLine[]; discountPercent: number; discountName: string; receive: Receive; address?: string; job?: string; company?: string; extras?: Extra[] }

/** `t` puts it in the visitor's language. Emails to the store stay in English. */
export function availability({ stock, wait }: Pick<ShopItem, 'stock' | 'wait'>, t: Translate = same): string {
  if (!stock) return t('Ask about availability');
  return wait ? t(`${STOCK_LABELS[stock]}, usually {wait}`, { wait: t(wait) }) : t(STOCK_LABELS[stock]);
}

export function unpricedNote(count: number, t: Translate = same): string {
  return !count ? '' : count === 1 ? t('1 product has no price yet. We will include it in your quote.') : t('{count} products have no price yet. We will include them in your quote.', { count });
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
  if (order.company) lines.unshift(`Trade account: ${order.company}`);
  if (order.job) lines.unshift(`Job name or PO number: ${order.job}`);
  if (order.extras?.length) lines.push(`Also asked us to quote: ${order.extras.join(', ')}`);
  return [...lines, '', ...sums, '', RECEIVE_OPTIONS[order.receive]].join('\n');
}
