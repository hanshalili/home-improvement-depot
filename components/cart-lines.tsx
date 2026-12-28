'use client';
import Link from 'next/link';
import { unpricedNote } from '@/lib/quote';
import { sizeNote } from '@/lib/requested-size';
import { cabinetOf, cartTotals, formatMoney } from '@/lib/shop';
import type { CartLine } from '@/lib/shop';
import { CabinetDrawing } from './cabinet-drawing';
import { StockTag } from './price-tag';
import { QuantityField } from './quantity-field';
import { SiteImage } from './site-image';
import styles from './shop.module.css';
import { removeFromCart, setCartQuantity } from './use-cart';
import type { CartCustomer, CartState } from './use-cart';

export function CartMessages({ cart }: { cart: CartState }) {
  return <>
    {cart.removed > 0 && <p className="notice" role="status">{cart.removed === 1 ? 'A product is' : `${cart.removed} products are`} no longer available and {cart.removed === 1 ? 'was' : 'were'} taken out of your cart.</p>}
    {cart.failed && <div className="form-error" role="alert">We could not load your cart. <button type="button" className={styles.remove} onClick={cart.reload}>Try again</button></div>}
    {cart.loading && !cart.lines.length && <p className={styles.empty} role="status">Loading your cart…</p>}
  </>;
}

export function CartLines({ lines, onLeave }: { lines: CartLine[]; onLeave?: () => void }) {
  return <ul className={styles.lines}>{lines.map(({ item, quantity }) => { const cabinet = cabinetOf(item.size), size = sizeNote(item); return <li key={item.id}>
    <Link href={item.href} className={styles.picture} tabIndex={-1} aria-hidden="true" onClick={onLeave}>{cabinet ? <CabinetDrawing name={item.name} size={cabinet}/> : <SiteImage src={item.image} alt="" fill sizes="110px"/>}</Link>
    <div>
      <h3><Link href={item.href} onClick={onLeave}>{item.name}</Link></h3>
      {size && <p className={styles.unit}>Size: {size}</p>}
      <p className={styles.unit}>{item.code && `Code ${item.code}`}{item.code && item.price && ' · '}{item.price && `${formatMoney(item.price.priceCents)} each`}</p>
      <StockTag stock={item.stock} wait={item.wait}/>
      <QuantityField name={item.name} value={quantity} onChange={(next) => setCartQuantity(item.id, next)}/>
      <button type="button" className={styles.remove} aria-label={`Remove ${item.name} from cart`} onClick={() => removeFromCart(item.id)}>Remove</button>
    </div>
    <p className={styles.lineTotal}>{item.price ? <>{item.price.saveCents > 0 && <s><span className="sr-only">Regular price </span>{formatMoney(item.price.listCents * quantity)}</s>}{formatMoney(item.price.priceCents * quantity)}</> : 'Request price'}</p>
  </li>; })}</ul>;
}

export function CartTotals({ lines, customer }: { lines: CartLine[]; customer: CartCustomer | null }) {
  const totals = cartTotals(lines.map(({ item, quantity }) => ({ price: item.price, quantity })));
  const sampled = lines.some(({ item }) => item.sample);
  return <>
    <dl className={styles.specs}>
      {totals.saveCents > 0 && <>
        <div><dt>Regular price</dt><dd>{formatMoney(totals.listCents)}</dd></div>
        <div><dt>{customer?.levelName ? `${customer.levelName} discount` : 'Your discount'} ({customer?.discountPercent}%)</dt><dd>−{formatMoney(totals.saveCents)}</dd></div>
      </>}
      <div className={styles.grand}><dt>Subtotal</dt><dd>{totals.unpriced === lines.length ? 'To be quoted' : formatMoney(totals.totalCents)}</dd></div>
    </dl>
    {totals.unpriced > 0 && <p className={styles.small}>{unpricedNote(totals.unpriced)}</p>}
    {sampled && <p className={`${styles.small} ${styles.sample}`}>Some prices and stock here are samples for testing.</p>}
  </>;
}
