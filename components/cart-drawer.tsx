'use client';
import { useT } from '@/components/language';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { itemName } from '@/lib/names';
import { CartLines, CartMessages, CartTotals } from './cart-lines';
import { ArrowIcon, CheckIcon, CloseIcon } from './icons';
import { letGo, slideAway, slideIn } from './panels';
import styles from './shop.module.css';
import { closeCart, forgetTakenOut, useCartLines, useCartPanel } from './use-cart';

function DrawerContent({ added, name }: { added: string; name: string }) {
  const t = useT();
  const cart = useCartLines();
  useEffect(() => forgetTakenOut, []);
  const line = cart.lines.find(({ item }) => item.id === added), justAdded = line ? itemName(t, line.item) : name;
  return <>
    <div className={styles.drawerHead}><h2 id="cart-drawer-title">{t('Your cart')}</h2><button type="button" className="icon-button" aria-label={t('Close cart')} onClick={closeCart}><CloseIcon/></button></div>
    <div className={styles.drawerBody}>
      <p className={styles.justAdded} role="status">{justAdded && <><CheckIcon className="pulse"/><span>{t('{name} is in your cart.', { name: justAdded })}</span></>}</p>
      <CartMessages cart={cart}/>
      <CartLines lines={cart.lines} waiting={cart.waiting} first={added} onLeave={closeCart}/>
      {cart.empty && <div className={styles.empty}><p>{t('Your cart is empty.')}</p><Link href="/products" className="button button-outline" onClick={closeCart}>{t('Shop all products')} <ArrowIcon/></Link></div>}
    </div>
    <div className={styles.drawerFoot}>
      {cart.lines.length + cart.waiting.length > 0 && <><CartTotals lines={cart.lines} customer={cart.customer} waiting={cart.waiting.length > 0}/><Link href="/cart" className="button button-primary" onClick={closeCart}>{t('Review and request a quote')} <ArrowIcon/></Link></>}
      <button type="button" className="text-link" onClick={closeCart}>{t('Keep shopping')}</button>
    </div>
  </>;
}

/** The browser's own dialog keeps the keyboard inside it, closes on Escape, and returns to the button that opened it. */
export function CartDrawer() {
  const panel = useCartPanel(), { open } = panel;
  // The cart keeps what it shows while it slides away.
  const [shown, setShown] = useState<typeof panel | null>(null);
  if (open && shown !== panel) setShown(panel);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) slideIn(dialog.current!); else slideAway(dialog.current); }, [open]);
  useEffect(() => letGo, []);
  return <dialog ref={dialog} tabIndex={-1} className={styles.drawer} aria-labelledby="cart-drawer-title" onCancel={(event) => { event.preventDefault(); closeCart(); }} onClose={() => { letGo(); setShown(null); closeCart(); }} onClick={(event) => { if (event.target === event.currentTarget) closeCart(); }}>
    <div className={styles.drawerPanel}>{shown && <DrawerContent added={shown.added} name={shown.name}/>}</div>
  </dialog>;
}
