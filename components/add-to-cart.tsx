'use client';
import { useT } from '@/components/language';
import { useId, useState } from 'react';
import { boxesFor } from '@/lib/shop';
import { MAX_QUANTITY } from '@/lib/stored-selection';
import { BoxNote } from './box-note';
import { CartIcon } from './icons';
import { QuantityField } from './quantity-field';
import styles from './shop.module.css';
import { addToCart, openCart, useCart } from './use-cart';

/** Adds to the cart and slides it open, so the customer sees it happened. `quick` leaves out the quantity box. */
export function AddToCart({ id, name, quick = false, disabled = false, box }: { id: string; name: string; quick?: boolean; disabled?: boolean; /** Flooring: the square feet one box covers. The customer can then type the square feet needed. */ box?: number }) {
  const t = useT();
  const [quantity, setQuantity] = useState(1);
  const [full, setFull] = useState(false);
  const [area, setArea] = useState('');
  const areaId = useId();
  const needed = box && Number(area) > 0 ? boxesFor(Number(area), box) : 0;
  function type(text: string) {
    setArea(text);
    const boxes = box && Number(text) > 0 ? boxesFor(Number(text), box) : 0;
    if (boxes >= 1 && boxes <= MAX_QUANTITY) setQuantity(boxes);
  }
  const inCart = useCart()[id] || 0;
  function add() {
    if (!addToCart(id, quantity)) { setFull(true); return; }
    setQuantity(1);
    setArea('');
    openCart(id);
  }
  return <div className={`${styles.add} ${quick ? styles.quick : ''}`}>
    {!quick && box && <div className={styles.boxes}>
      <label htmlFor={areaId}>{t('Square feet needed')}</label>
      <input id={areaId} type="number" inputMode="decimal" min={1} step="any" placeholder={t('For example, 250')} value={area} onChange={(event) => type(event.target.value)}/>
      <p>{t('We round up to whole boxes. One box covers {area} sq ft.', { area: box })}</p>
    </div>}
    {!quick && box && <p className={styles.boxesLabel}>{t('Boxes')}</p>}
    {!quick && <QuantityField name={name} value={quantity} onChange={(next) => { setQuantity(next); setArea(''); }}/>}
    {!quick && box && <div className={styles.covers} role="status">{needed > MAX_QUANTITY ? <p>{t('That is more than one order can hold online. Call us at (760) 688-4868 and we will quote it.')}</p> : <BoxNote boxes={quantity} box={box}/>}</div>}
    <button type="button" className="button button-primary" aria-label={t('Add to cart: {name}', { name })} disabled={disabled} onClick={add}><CartIcon/>{t('Add to cart')}</button>
    {(!quick || full || inCart > 0) && <p className={styles.added} role="status">{full ? t('Your cart is full. Send this quote first, or remove a product.') : inCart > 0 && <>{t('{count} in your cart.', { count: inCart })} <button type="button" onClick={() => openCart()}>{t('View cart')}</button></>}</p>}
  </div>;
}
