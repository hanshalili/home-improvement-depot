'use client';
import Link from 'next/link';
import { cartTotals, formatMoney } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import { CabinetDrawing } from './cabinet-drawing';
import { ArrowIcon } from './icons';
import { QuantityField } from './quantity-field';
import styles from './shop.module.css';
import { removeFromCart, setCartQuantity, useCart } from './use-cart';

export function CartView({ items }: { items: ShopItem[] }) {
  const quantities = useCart();
  const lines = items.filter((item) => item.sku in quantities).map((item) => ({ item, price: item.price, quantity: quantities[item.sku] }));
  const totals = cartTotals(lines);
  if (!lines.length) return <div className="empty-state"><h2>Your cart is empty.</h2><Link href="/shop" className="button button-primary">Shop cabinets <ArrowIcon/></Link></div>;
  return <div className={styles.cart}>
    <ul className={styles.lines}>{lines.map(({ item, price, quantity }) => <li key={item.sku}>
      <div className={styles.picture}><CabinetDrawing item={item}/></div>
      <div><h2><Link href={`/shop/${item.slug}`}>{item.lineName} {item.name}</Link></h2><p className={styles.unit}>SKU {item.sku} · {formatMoney(price.priceCents)} each</p><QuantityField name={item.name} value={quantity} onChange={(next) => setCartQuantity(item.sku, next)}/><button type="button" className={styles.remove} aria-label={`Remove ${item.name} from cart`} onClick={() => removeFromCart(item.sku)}>Remove</button></div>
      <p className={styles.lineTotal}>{price.saveCents > 0 && <s><span className="sr-only">Regular price </span>{formatMoney(price.listCents * quantity)}</s>}{formatMoney(price.priceCents * quantity)}</p>
    </li>)}</ul>
    <aside className={`${styles.box} ${styles.totals}`} aria-label="Order summary"><h2>Order summary</h2>
      <dl className={styles.specs}>
        <div><dt>Regular price</dt><dd>{formatMoney(totals.listCents)}</dd></div>
        {totals.saveCents > 0 && <div><dt>Your discount ({lines[0].price.percent}%)</dt><dd>−{formatMoney(totals.saveCents)}</dd></div>}
        <div className={styles.grand}><dt>Total</dt><dd>{formatMoney(totals.totalCents)}</dd></div>
      </dl>
      <button type="button" className="button button-primary" disabled>Checkout is not connected yet</button>
      <p className={styles.small}>Checkout will open here once the Shopify store is connected. Tax and shipping are not included.</p>
    </aside>
  </div>;
}
