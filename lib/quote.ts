import { cartTotals, formatMoney, STOCK_LABELS } from './shop';
import type { Price, ShopItem, Stock } from './shop';
import { describe, english as same } from './i18n';
import type { Translate } from './i18n';

export const MAX_CART_LINES = 100;
export const MAX_JOB = 80;
export const RECEIVE_OPTIONS = { delivery: 'Delivery', pickup: 'Pick up at the showroom' } as const;
export type Receive = keyof typeof RECEIVE_OPTIONS;

/** Too long and heavy to deliver without a plan, so customers pick these up or call to arrange it. */
const PICKUP_ONLY = new Set(['countertops']);
export const isPickupOnly = (category: string): boolean => PICKUP_ONLY.has(category);
/** Whether everything in a cart is pickup only, some of it, or nothing. */
export function pickupNote(items: Pick<ShopItem, 'category'>[]): 'all' | 'some' | null {
  const count = items.filter(({ category }) => isPickupOnly(category)).length;
  return !count ? null : count === items.length ? 'all' : 'some';
}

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
export interface QuoteLine { id: string; code: string | null; name: string; size?: string; quantity: number; price: Price | null; stock: Stock | null; wait: string; sample: boolean; /** Left out of a delivery. */ pickup?: true }
export interface QuoteOrder { lines: QuoteLine[]; discountPercent: number; discountName: string; receive: Receive; address?: string; job?: string; company?: string; extras?: Extra[] }

/** `t` puts it in the visitor's language. Emails to the store stay in English. */
export function availability({ stock, wait }: Pick<ShopItem, 'stock' | 'wait'>, t: Translate = same): string {
  if (!stock) return t('Ask about availability');
  return wait ? t(`${STOCK_LABELS[stock]}, usually {wait}`, { wait: describe(t, wait) }) : t(STOCK_LABELS[stock]);
}

/** The same for the store, which is the one to find out. */
export const storeStock = (line: Pick<ShopItem, 'stock' | 'wait'>): string => line.stock ? availability(line) : 'Stock not checked';

export function unpricedNote(count: number, t: Translate = same): string {
  return !count ? '' : count === 1 ? t('1 product has no price yet. We will include it in your quote.') : t('{count} products have no price yet. We will include them in your quote.', { count });
}

/** One line, split up the way the store packs it. Floors say how many boxes, and what those boxes cover. */
export function packed({ name, code, size = '', quantity }: Pick<QuoteLine, 'name' | 'code' | 'size' | 'quantity'>) {
  const cover = /(?:^|, )\d+ box(?:es)? covers? ([\d.]+ sq ft)$/.exec(size);
  return {
    count: cover ? `${quantity} ${quantity === 1 ? 'box' : 'boxes'}` : String(quantity),
    title: cover ? `${quantity} ${quantity === 1 ? 'box' : 'boxes'} of ${name}` : `${quantity} x ${name}`,
    size: cover ? size.slice(0, cover.index) : size,
    covers: cover?.[1] ?? '',
    // Some names already hold the code, as in "A001+ Luxury Vinyl Plank".
    code: code && !` ${name} `.includes(` ${code} `) ? code : '',
  };
}

/** The first product and how many more there are, for a list of requests. */
export const orderSummary = ({ lines }: Pick<QuoteOrder, 'lines'>): string => lines.length ? `${packed(lines[0]).title}${lines.length > 1 ? ` + ${lines.length - 1} more` : ''}` : 'No products';

/** What the store still has to find out before it can answer. */
export function quoteSteps({ lines, extras, receive }: QuoteOrder): string[] {
  const some = (count: number) => count < lines.length ? `${count} of ${lines.length} products` : count === 1 ? 'the product' : `all ${count} products`;
  const unpriced = lines.filter(({ price }) => !price).length, unchecked = lines.filter(({ stock }) => !stock).length;
  return [
    unpriced > 0 && `Set the price for ${some(unpriced)}`,
    unchecked > 0 && `Check the stock for ${some(unchecked)}`,
    Boolean(extras?.length) && `Add the extras they asked for: ${extras!.join(', ')}`,
    receive === 'delivery' ? 'Confirm the delivery and what it costs' : 'Agree on a pickup day',
    receive === 'delivery' && lines.some(({ pickup }) => pickup) && 'Agree on a pickup day for the countertops, which are local pickup only',
  ].filter((step) => typeof step === 'string');
}

/** Email programs cut off very long links, so a long order leaves its list out. */
const MAX_REPLY = 1500;
/** The store's answer, started for it: the order with blanks where only the store knows the number. */
export function quoteReply(name: string, reference: string, order: QuoteOrder): string {
  const list = orderText(order, true);
  return [`Hi ${name},`, `Thank you for your request ${reference}. Here is your quote.`, ...(list.length > MAX_REPLY ? [] : [list]), 'Home Improvement Depot\n(760) 688-4868'].join('\n\n');
}

/** Plain text for emails. `blanks` leaves room for the store to fill in what is not known yet. */
export function orderText(order: QuoteOrder, blanks = false): string {
  const totals = cartTotals(order.lines);
  const lines = order.lines.map((line) => [line, packed(line)] as const).map(([{ quantity, price, sample, ...item }, { title, code, size, covers }]) => [
    `${title}${code ? ` (${code})` : ''}`,
    ...(size ? [`   Size: ${size}`] : []),
    ...(covers ? [`   Covers: ${covers}`] : []),
    price ? `   ${formatMoney(price.priceCents)} each${price.saveCents ? ` (${price.deal ? `${price.percent}% off the ` : ''}list price${price.deal ? ' of' : ''} ${formatMoney(price.listCents)})` : ''}, ${formatMoney(price.priceCents * quantity)} together${sample ? ' [SAMPLE PRICE]' : ''}` : blanks ? '   Price: ____' : '   Price requested',
    blanks && !item.stock ? '   Availability: ____' : `   ${availability(item)}`,
  ].join('\n'));
  const sums = [
    totals.saveCents > 0 && `List price: ${formatMoney(totals.listCents)}`,
    totals.dealCents > 0 && `Deals: -${formatMoney(totals.dealCents)}`,
    totals.ownCents > 0 && `Discount (${order.discountName ? `${order.discountName}, ` : ''}${order.discountPercent}%): -${formatMoney(totals.ownCents)}`,
    `Total before tax and delivery: ${totals.unpriced && blanks ? '____' : totals.unpriced === order.lines.length ? 'to be quoted' : formatMoney(totals.totalCents)}`,
    !blanks && totals.unpriced > 0 && totals.unpriced < order.lines.length && `Not in this total: ${totals.unpriced} ${totals.unpriced === 1 ? 'product' : 'products'} waiting for a price`,
  ].filter(Boolean);
  if (order.company) lines.unshift(`Trade account: ${order.company}`);
  if (order.job) lines.unshift(`Job name or PO number: ${order.job}`);
  if (order.extras?.length) lines.push(`Also asked us to quote: ${order.extras.join(', ')}`);
  const collected = order.receive === 'delivery' ? order.lines.filter(({ pickup }) => pickup).map(({ name }) => name) : [];
  return [...lines, '', ...sums, '', RECEIVE_OPTIONS[order.receive], ...(collected.length ? [`Local pickup only: ${collected.join(', ')}`] : [])].join('\n');
}
