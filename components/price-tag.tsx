import { useT } from '@/components/language';
import { availability } from '@/lib/quote';
import { formatMoney } from '@/lib/shop';
import type { Price, Stock } from '@/lib/shop';
import styles from './shop.module.css';

export function PriceTag({ price, from = false, small = false }: { price: Price | null; from?: boolean; small?: boolean }) {
  const t = useT();
  const className = `${styles.price} ${small ? styles.smallPrice : ''}`;
  if (!price) return <div className={className}><p><strong className={styles.request}>{t('Request price')}</strong></p></div>;
  const start = from && <span className={styles.from}>{t('From')} </span>;
  if (!price.saveCents) return <div className={className}><p>{start}<span className="sr-only">{t('Price')} </span><strong>{formatMoney(price.priceCents)}</strong></p></div>;
  return <div className={className}>
    {!small && <span className={styles.badge}>{t('Your price')}</span>}
    <p>{start}<strong>{formatMoney(price.priceCents)}</strong> <s><span className="sr-only">{t('Regular price')} </span>{formatMoney(price.listCents)}</s></p>
    <p className={styles.save}>{t('You save {amount} ({percent}% off)', { amount: formatMoney(price.saveCents), percent: price.percent })}</p>
  </div>;
}

export function StockTag({ stock, wait }: { stock: Stock | null; wait: string }) {
  const t = useT();
  // Nothing is better than a line on every product that says the store does not know.
  if (!stock) return null;
  return <p className={styles.stock} data-stock={stock}>{availability({ stock, wait }, t)}</p>;
}

/** For a product with several sizes, which can differ. */
export function StockSummary({ stocks, wait }: { stocks: Stock[]; wait: string }) {
  const t = useT();
  if (stocks.length < 2) return <StockTag stock={stocks[0] ?? null} wait={wait}/>;
  return <p className={styles.stock} data-stock="in-stock">{t('In stock or order only, by size')}</p>;
}
