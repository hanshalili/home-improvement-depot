'use client';
import { useT } from '@/components/language';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { boxesFor, readSquareFeet } from '@/lib/shop';
import { MAX_QUANTITY } from '@/lib/stored-selection';
import { BoxNote } from './box-note';
import { CartIcon, CheckIcon } from './icons';
import { IconSwap } from './icon-swap';
import { QuantityField } from './quantity-field';
import styles from './shop.module.css';
import { addToCart, openCart, useCart } from './use-cart';
import { useEarlyTap } from './use-early-tap';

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
  const area = box && !quick ? kept : '', feet = readSquareFeet(area), unclear = Boolean(area.trim()) && !feet;
  const needed = box && feet ? boxesFor(feet, box) : 0;
  const quantity = needed >= 1 && needed <= MAX_QUANTITY ? needed : typed;
  const inCart = useCart()[id] || 0;
  // The box is not driven by React, so a number typed while the page is still loading is kept, not wiped, once the page wakes up.
  const input = useRef<HTMLInputElement>(null), button = useRef<HTMLButtonElement>(null), woke = useRef(false);
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    if (!woke.current) { woke.current = true; if (field.value && field.value !== area) { keepArea(field.value); return; } }
    if (field.value !== area) field.value = area;
  }, [area]);
  useEarlyTap(button);
  function add() {
    if (unclear) { input.current?.focus(); return; }
    if (!addToCart(id, quantity)) { setFull(true); return; }
    setQuantity(1);
    if (area) keepArea('');
    setDone(true);
    openCart(id, name);
  }
  return <div className={`${styles.add} ${quick ? styles.quick : ''}`}>
    {!quick && box && <div className={styles.boxes}>
      <label htmlFor={areaId}>{t('Square feet needed')}</label>
      <input id={areaId} type="text" inputMode="decimal" autoComplete="off" placeholder={t('For example, 250')} ref={input} defaultValue="" aria-invalid={unclear || undefined} aria-describedby={`${areaId}-help`} onChange={(event) => keepArea(event.target.value)}/>
      <p id={`${areaId}-help`} role="status" data-unclear={unclear || undefined}>{unclear ? t('Type the square feet as one number, such as 250.') : t('We round up to whole boxes. One box covers {area} sq ft.', { area: box })}</p>
    </div>}
    {!quick && box && <p className={styles.boxesLabel}>{t('Boxes')}</p>}
    {!quick && <QuantityField name={name} value={quantity} onChange={(next) => { setQuantity(next); if (area) keepArea(''); }}/>}
    {!quick && box && <div className={styles.covers} role="status">{needed > MAX_QUANTITY ? <p>{t('That is more than one order can hold online. Call us at (760) 688-4868 and we will quote it.')}</p> : <BoxNote boxes={quantity} box={box}/>}</div>}
    <button ref={button} type="button" data-early="" className="button button-primary" aria-label={t('Add to cart: {name}', { name })} disabled={disabled} onClick={add}><IconSwap on={done} from={<CartIcon/>} to={<CheckIcon/>}/>{t('Add to cart')}</button>
    {(!quick || full || inCart > 0) && <p className={styles.added} role="status">{full ? t('Your cart is full. Send this quote first, or remove a product.') : inCart > 0 && <>{t('{count} in your cart.', { count: inCart })} <button type="button" onClick={() => openCart()}>{t('View cart')}</button></>}</p>}
  </div>;
}
