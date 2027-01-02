'use client';
import { useT } from '@/components/language';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { itemName, sizeIn } from '@/lib/names';
import { unpricedNote } from '@/lib/quote';
import { sizeNote } from '@/lib/requested-size';
import { cabinetOf, cartTotals, codeLabel, formatMoney } from '@/lib/shop';
import type { CartLine } from '@/lib/shop';
import { CabinetDrawing } from './cabinet-drawing';
import { StockTag } from './price-tag';
import { QuantityField } from './quantity-field';
import { BoxNote } from './box-note';
import { SiteImage } from './site-image';
import styles from './shop.module.css';
import { putBack, setCartQuantity, takeOut, useTakenOut } from './use-cart';
import type { CartCustomer, CartState } from './use-cart';
import { useGlide } from './use-glide';
import { whole } from './whole';

export function CartMessages({ cart }: { cart: Pick<CartState, 'lines' | 'loading' | 'failed' | 'removed' | 'outOfStock' | 'reload'> }) {
  const t = useT();
  return <>
    {cart.removed > 0 && <p className="notice" role="status">{cart.removed === 1 ? t('A product is no longer available and was taken out of your cart.') : t('{count} products are no longer available and were taken out of your cart.', { count: cart.removed })}</p>}
    {cart.outOfStock.map((item) => <p key={item.id} className="notice" role="status">{t('{name} is out of stock, so it was taken out of your cart.', { name: itemName(t, item) })}</p>)}
    {cart.failed && <div className="form-error" role="alert">{t('We could not load your cart.')} <button type="button" className={styles.remove} onClick={cart.reload}>{t('Try again')}</button></div>}
    <p className="sr-only" role="status">{cart.loading && !cart.lines.length && t('Loading your cart…')}</p>
  </>;
}

function Line({ line: { item, quantity }, back, onLeave }: { line: CartLine; back: boolean; onLeave?: () => void }) {
  const t = useT();
  const cabinet = cabinetOf(item.size), name = itemName(t, item), size = sizeIn(t, sizeNote(item));
  const remove = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (back) remove.current?.focus(); }, [back]);
  return <li data-row={item.id}>
    <Link href={item.href} className={styles.picture} data-fill={item.fills} tabIndex={-1} aria-hidden="true" onClick={onLeave}>{cabinet ? <CabinetDrawing name={name} size={cabinet}/> : <SiteImage src={item.image} alt="" fill sizes="110px"/>}</Link>
    <div>
      <h3><Link href={item.href} onClick={onLeave}>{whole(name)}</Link></h3>
      {size && <p className={styles.unit}>{t('Size')}: {whole(size)}</p>}
      <p className={styles.unit}>{item.code && `${t(codeLabel(item.category))} ${item.code}`}{item.code && item.price && ' · '}{item.price && `${formatMoney(item.price.priceCents)} ${t('each')}`}</p>
      <StockTag stock={item.stock} wait={item.wait}/>
    </div>
    <p className={styles.lineTotal} data-open={!item.price}>{item.price ? <>{item.price.saveCents > 0 && <span className={styles.cut}>{item.price.deal && <b>-{item.price.percent}%</b>}<s><span className="sr-only">{t('List price')} </span>{formatMoney(item.price.listCents * quantity)}</s></span>}{formatMoney(item.price.priceCents * quantity)}</> : t('Request price')}</p>
    <div className={styles.amount}>
      <QuantityField name={name} value={quantity} onChange={(next) => setCartQuantity(item.id, next)}/>
      <button ref={remove} type="button" className={styles.remove} aria-label={t('Remove {name} from cart', { name })} onClick={() => takeOut(item.id, name)}>{t('Remove')}</button>
      <BoxNote boxes={quantity} box={item.boxSquareFeet} className={styles.unit}/>
    </div>
  </li>;
}

/** Stands where a product was, in case it was taken out by accident. */
function Gone({ name }: { name: string }) {
  const t = useT();
  const undo = useRef<HTMLButtonElement>(null), said = useId();
  useEffect(() => undo.current?.focus(), []);
  return <li className={styles.gone}><p id={said}>{t('{name} was removed.', { name })}</p><button ref={undo} type="button" aria-describedby={said} onClick={putBack}>{t('Undo')}</button></li>;
}

/** Keeps a product's place until its name and price arrive, so nothing jumps when they do. */
const Waiting = ({ id }: { id: string }) => <li className={styles.waiting} data-row={id} aria-hidden="true"><span className={styles.picture}/><p><i/><i/><i/></p></li>;

/** `first` is a product just added: it comes first, right under the words that say so. */
export function CartLines({ lines, waiting = [], first, onLeave }: { lines: CartLine[]; waiting?: string[]; first?: string; onLeave?: () => void }) {
  const last = useTakenOut(), list = useRef<HTMLUListElement>(null);
  const gone = last && !last.back && !lines.some(({ item }) => item.id === last.id) ? last : null;
  useGlide(list);
  const rows = lines.map((line) => ({ id: line.item.id, row: <Line key={line.item.id} line={line} back={last?.back === true && last.id === line.item.id} onLeave={onLeave}/> }));
  rows.push(...waiting.map((id) => ({ id, row: <Waiting key={`waiting-${id}`} id={id}/> })));
  if (gone) rows.splice(gone.at, 0, { id: gone.id, row: <Gone key={`gone-${gone.id}`} name={gone.name}/> });
  const at = rows.findIndex(({ id }) => id === first);
  if (at > 0) rows.unshift(...rows.splice(at, 1));
  return rows.length > 0 && <ul ref={list} className={styles.lines}>{rows.map(({ row }) => row)}</ul>;
}

/** While a product's price is on its way there is no subtotal yet, and none is guessed. */
export function CartTotals({ lines, customer, waiting = false }: { lines: CartLine[]; customer: CartCustomer | null; waiting?: boolean }) {
  const t = useT();
  const totals = cartTotals(lines.map(({ item, quantity }) => ({ price: item.price, quantity })));
  const sampled = lines.some(({ item }) => item.sample);
  return <>
    <dl className={styles.specs}>
      {totals.saveCents > 0 && <>
        <div><dt>{t('List price')}</dt><dd>{formatMoney(totals.listCents)}</dd></div>
        {totals.dealCents > 0 && <div><dt>{t('Deals')}</dt><dd className={styles.saved}>−{formatMoney(totals.dealCents)}</dd></div>}
        {totals.ownCents > 0 && <div><dt>{customer?.levelName ? t('{level} discount', { level: customer.levelName }) : t('Your discount')} ({customer?.discountPercent}%)</dt><dd>−{formatMoney(totals.ownCents)}</dd></div>}
      </>}
      <div className={styles.grand}><dt>{t('Subtotal')}</dt><dd>{waiting ? <i className={styles.bar}/> : totals.unpriced === lines.length ? t('To be quoted') : formatMoney(totals.totalCents)}</dd></div>
    </dl>
    {totals.unpriced > 0 && <p className={styles.small}>{unpricedNote(totals.unpriced, t)}</p>}
    {sampled && <p className={`${styles.small} ${styles.sample}`}>{t('Some prices and stock here are samples for testing.')}</p>}
  </>;
}
