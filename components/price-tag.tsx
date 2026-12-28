import { availability } from '@/lib/quote';
import { formatMoney, STOCK_LABELS } from '@/lib/shop';
import type { Price, Stock } from '@/lib/shop';
import styles from './shop.module.css';

export function PriceTag({ price, from = false, small = false }: { price: Price | null; from?: boolean; small?: boolean }) {
  const className = `${styles.price} ${small ? styles.smallPrice : ''}`;
  if (!price) return <div className={className}><p><strong className={styles.request}>Request price</strong></p></div>;
  const start = from && <span className={styles.from}>From </span>;
  if (!price.saveCents) return <div className={className}><p>{start}<span className="sr-only">Price </span><strong>{formatMoney(price.priceCents)}</strong></p></div>;
  return <div className={className}>
    {!small && <span className={styles.badge}>Your price</span>}
    <p>{start}<strong>{formatMoney(price.priceCents)}</strong> <s><span className="sr-only">Regular price </span>{formatMoney(price.listCents)}</s></p>
    <p className={styles.save}>You save {formatMoney(price.saveCents)} ({price.percent}% off)</p>
  </div>;
}

export function StockTag({ stock, wait }: { stock: Stock | null; wait: string }) {
  return <p className={styles.stock} data-stock={stock || 'unknown'}>{availability({ stock, wait })}</p>;
}

/** For a product with several sizes, which can differ. */
export function StockSummary({ stocks, wait }: { stocks: Stock[]; wait: string }) {
  if (stocks.length < 2) return <StockTag stock={stocks[0] ?? null} wait={wait}/>;
  return <p className={styles.stock} data-stock="in-stock">{STOCK_LABELS['in-stock']} or {STOCK_LABELS['order-only'].toLowerCase()}, by size</p>;
}
