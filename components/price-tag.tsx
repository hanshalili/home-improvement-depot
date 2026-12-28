import { formatMoney } from '@/lib/shop';
import type { Price } from '@/lib/shop';
import styles from './shop.module.css';

export function PriceTag({ price }: { price: Price }) {
  if (!price.saveCents) return <div className={styles.price}><p><span className="sr-only">Price </span><strong>{formatMoney(price.priceCents)}</strong></p></div>;
  return <div className={styles.price}>
    <span className={styles.badge}>Your price</span>
    <p><strong>{formatMoney(price.priceCents)}</strong> <s><span className="sr-only">Regular price </span>{formatMoney(price.listCents)}</s></p>
    <p className={styles.save}>You save {formatMoney(price.saveCents)} ({price.percent}% off)</p>
  </div>;
}
