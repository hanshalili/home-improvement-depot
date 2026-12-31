'use client';
import { useT } from '@/components/language';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { boxesFor } from '@/lib/shop';
import { MAX_QUANTITY } from '@/lib/stored-selection';
import { BoxNote } from './box-note';
import { CartIcon, CheckIcon } from './icons';
import { IconSwap } from './icon-swap';
import { QuantityField } from './quantity-field';
import styles from './shop.module.css';
import { addToCart, openCart, useCart } from './use-cart';

// The square feet a customer typed stay while they look at another series or color, until the tab is closed.
const AREA_KEY = 'hid-floor-area', AREA_EVENT = 'hid-floor-area';
const readArea = () => { try { return sessionStorage.getItem(AREA_KEY) ?? ''; } catch { return ''; } };
function keepArea(text: string) {
  try { if (text) sessionStorage.setItem(AREA_KEY, text); else sessionStorage.removeItem(AREA_KEY); } catch { /* Private browsing: the number just is not kept. */ }
  window.dispatchEvent(new Event(AREA_EVENT));
}
const watchArea = (changed: () => void) => { window.addEventListener(AREA_EVENT, changed); return () => window.removeEventListener(AREA_EVENT, changed); };

/** Adds to the cart and slides it open, so the customer sees it happened. `quick` leaves out the quantity box. */
export function AddToCart({ id, name, quick = false, disabled = false, box }: { id: string; name: string; quick?: boolean; disabled?: boolean; /** Flooring: the square feet one box covers. The customer can then type the square feet needed. */ box?: number }) {
  const t = useT();
  const [typed, setQuantity] = useState(1);
  const [full, setFull] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const timer = setTimeout(() => setDone(false), 1800); return () => clearTimeout(timer); }, [done]);
  const areaId = useId();
  const kept = useSyncExternalStore(watchArea, readArea, () => '');
  const area = box && !quick ? kept : '';
  const needed = box && Number(area) > 0 ? boxesFor(Number(area), box) : 0;
  const quantity = needed >= 1 && needed <= MAX_QUANTITY ? needed : typed;
  const inCart = useCart()[id] || 0;
  // The box is not driven by React, so a number typed while the page is still loading is kept, not wiped, once the page wakes up.
  const input = useRef<HTMLInputElement>(null), woke = useRef(false);
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    if (!woke.current) { woke.current = true; if (field.value && field.value !== area) { keepArea(field.value); return; } }
    if (field.value !== area && !(field.validity.badInput && !area)) field.value = area;
  }, [area]);
  function add() {
    if (!addToCart(id, quantity)) { setFull(true); return; }
    setQuantity(1);
    if (area) keepArea('');
    setDone(true);
    openCart(id, name);
  }
  return <div className={`${styles.add} ${quick ? styles.quick : ''}`}>
    {!quick && box && <div className={styles.boxes}>
      <label htmlFor={areaId}>{t('Square feet needed')}</label>
      <input id={areaId} type="number" inputMode="decimal" min={1} step="any" placeholder={t('For example, 250')} ref={input} defaultValue="" onChange={(event) => keepArea(event.target.value)}/>
      <p>{t('We round up to whole boxes. One box covers {area} sq ft.', { area: box })}</p>
    </div>}
    {!quick && box && <p className={styles.boxesLabel}>{t('Boxes')}</p>}
    {!quick && <QuantityField name={name} value={quantity} onChange={(next) => { setQuantity(next); if (area) keepArea(''); }}/>}
    {!quick && box && <div className={styles.covers} role="status">{needed > MAX_QUANTITY ? <p>{t('That is more than one order can hold online. Call us at (760) 688-4868 and we will quote it.')}</p> : <BoxNote boxes={quantity} box={box}/>}</div>}
    <button type="button" className="button button-primary" aria-label={t('Add to cart: {name}', { name })} disabled={disabled} onClick={add}><IconSwap on={done} from={<CartIcon/>} to={<CheckIcon/>}/>{t('Add to cart')}</button>
    {(!quick || full || inCart > 0) && <p className={styles.added} role="status">{full ? t('Your cart is full. Send this quote first, or remove a product.') : inCart > 0 && <>{t('{count} in your cart.', { count: inCart })} <button type="button" onClick={() => openCart()}>{t('View cart')}</button></>}</p>}
  </div>;
}
