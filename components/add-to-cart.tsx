'use client';
import { useT } from '@/components/language';
import { useState } from 'react';
import { CartIcon } from './icons';
import { QuantityField } from './quantity-field';
import styles from './shop.module.css';
import { addToCart, openCart, useCart } from './use-cart';

/** Adds to the cart and slides it open, so the customer sees it happened. `quick` leaves out the quantity box. */
export function AddToCart({ id, name, quick = false, disabled = false }: { id: string; name: string; quick?: boolean; disabled?: boolean }) {
  const t = useT();
  const [quantity, setQuantity] = useState(1);
  const [full, setFull] = useState(false);
  const inCart = useCart()[id] || 0;
  function add() {
    if (!addToCart(id, quantity)) { setFull(true); return; }
    setQuantity(1);
    openCart(id);
  }
  return <div className={`${styles.add} ${quick ? styles.quick : ''}`}>
    {!quick && <QuantityField name={name} value={quantity} onChange={setQuantity}/>}
    <button type="button" className="button button-primary" aria-label={t('Add to cart: {name}', { name })} disabled={disabled} onClick={add}><CartIcon/>{t('Add to cart')}</button>
    {(!quick || full || inCart > 0) && <p className={styles.added} role="status">{full ? t('Your cart is full. Send this quote first, or remove a product.') : inCart > 0 && <>{t('{count} in your cart.', { count: inCart })} <button type="button" onClick={() => openCart()}>{t('View cart')}</button></>}</p>}
  </div>;
}
