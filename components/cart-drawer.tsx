'use client';
import { useT } from '@/components/language';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { CartLines, CartMessages, CartTotals } from './cart-lines';
import { ArrowIcon, CheckIcon, CloseIcon } from './icons';
import styles from './shop.module.css';
import { closeCart, useCartLines, useCartPanel } from './use-cart';

function DrawerContent({ added, name }: { added: string; name: string }) {
  const t = useT();
  const cart = useCartLines();
  const justAdded = cart.lines.find(({ item }) => item.id === added)?.item.name ?? name;
  return <>
    <div className={styles.drawerHead}><h2 id="cart-drawer-title">{t('Your cart')}</h2><button type="button" className="icon-button" aria-label={t('Close cart')} onClick={closeCart}><CloseIcon/></button></div>
    <div className={styles.drawerBody}>
      <p className={styles.justAdded} role="status">{justAdded && <><CheckIcon className="pulse"/><span>{t('{name} is in your cart.', { name: justAdded })}</span></>}</p>
      <CartMessages cart={cart}/>
      {cart.empty ? <p className={styles.empty}>{t('Your cart is empty.')}</p> : <CartLines lines={cart.lines} onLeave={closeCart}/>}
    </div>
    <div className={styles.drawerFoot}>
      {cart.lines.length > 0 && <><CartTotals lines={cart.lines} customer={cart.customer}/><Link href="/cart" className="button button-primary" onClick={closeCart}>{t('Review and request a quote')} <ArrowIcon/></Link></>}
      <button type="button" className="text-link" onClick={closeCart}>{t('Keep shopping')}</button>
    </div>
  </>;
}

/** The browser's own dialog keeps the keyboard inside it, closes on Escape, and returns to the button that opened it. */
export function CartDrawer() {
  const { open, added, name } = useCartPanel();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal(); else dialog.current?.close();
    document.documentElement.classList.toggle('cart-open', open);
    return () => document.documentElement.classList.remove('cart-open');
  }, [open]);
  return <dialog ref={dialog} className={styles.drawer} aria-labelledby="cart-drawer-title" onClose={closeCart} onClick={(event) => { if (event.target === event.currentTarget) closeCart(); }}>
    <div className={styles.drawerPanel}>{open && <DrawerContent added={added} name={name}/>}</div>
  </dialog>;
}
