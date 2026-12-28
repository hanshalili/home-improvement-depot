'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CartIcon } from './icons';
import { QuantityField } from './quantity-field';
import styles from './shop.module.css';
import { addToCart, useCart } from './use-cart';

export function AddToCart({ sku, name }: { sku: string; name: string }) {
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const inCart = useCart()[sku] || 0;
  return <div className={styles.add}>
    <QuantityField name={name} value={quantity} onChange={setQuantity}/>
    <button type="button" className="button button-primary" aria-label={`Add ${name} to cart`} onClick={() => { addToCart(sku, quantity); setQuantity(1); setAdded(true); }}><CartIcon/>Add to cart</button>
    <p className={styles.added} role="status">{added && inCart > 0 && <>{inCart} in your cart. <Link href="/cart">View cart</Link></>}</p>
  </div>;
}
