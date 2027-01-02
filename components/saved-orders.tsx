'use client';
import { useLocale, useT } from './language';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { dayIn } from '@/lib/i18n';
import { itemName } from '@/lib/names';
import { MAX_CART_LINES } from '@/lib/quote';
import { cartWith } from '@/lib/saved-orders';
import type { SavedOrder } from '@/lib/saved-orders';
import type { ShopItem } from '@/lib/shop';
import { ArrowIcon } from './icons';
import styles from './saved-orders.module.css';
import { readCart, replaceCart } from './use-cart';
import { removeOrder, useOrders } from './use-orders';

const SHOWN = 4;

export function SavedOrders() {
  const t = useT(), locale = useLocale();
  const dayOf = (at: number) => dayIn(locale, at);
  const orders = useOrders();
  const router = useRouter();
  const [known, setKnown] = useState<Record<string, ShopItem>>({});
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(''), [adding, setAdding] = useState('');
  const wanted = [...new Set((orders ?? []).flatMap(({ items }) => Object.keys(items).slice(0, SHOWN)))].slice(0, MAX_CART_LINES).join('\n');
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    // Only for the names on this page. The cart checks every product and price again.
    fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: wanted.split('\n') }), signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((found: { items: ShopItem[]; outOfStock: ShopItem[] } | null) => { if (found) setKnown(Object.fromEntries([...found.items, ...found.outOfStock].map((item) => [item.id, item]))); })
      .catch(() => { /* The orders can still be used without the names. */ });
    return () => controller.abort();
  }, [wanted]);
  /** A cart that already holds something is asked about first, so nobody doubles an order or mixes two jobs without knowing. */
  function again({ id, items }: SavedOrder, answer?: 'add' | 'replace') {
    const cart = readCart();
    if (!answer && Object.keys(cart).length) { setError(''); setAdding(id); return; }
    const next = answer === 'replace' ? items : cartWith(cart, items);
    if (!next) { setError(t('Your cart can hold up to {count} different products. Send or empty it first.', { count: MAX_CART_LINES })); return; }
    replaceCart(next);
    router.push('/cart');
  }
  if (!orders) return <p>{t('Loading your saved orders…')}</p>;
  if (!orders.length) return <div className="empty-state"><h2>{t('No saved orders yet.')}</h2><p>{t('Every request you send from this device is kept here. You can also save a cart under a job name.')}</p><Link href="/products" className="button button-primary">{t('Shop all products')} <ArrowIcon/></Link></div>;
  return <>
    {error && <div className="form-error" role="alert">{error}</div>}
    <ul className={styles.orders}>{orders.map((order) => {
      const entries = Object.entries(order.items), pieces = entries.reduce((sum, [, quantity]) => sum + quantity, 0);
      const title = order.name || t('Order of {day}', { day: dayOf(order.at) });
      const lines = entries.slice(0, SHOWN).filter(([id]) => known[id]);
      const more = entries.length - lines.length;
      return <li key={order.id}>
        <div>
          <h2>{title}</h2>
          <p>{order.reference ? t('Sent {day}, reference {reference}', { day: dayOf(order.at), reference: order.reference }) : t('Saved {day}, not sent', { day: dayOf(order.at) })} · {pieces === 1 ? t('1 piece') : t('{count} pieces', { count: pieces })}</p>
          {lines.length > 0 && <ul>{lines.map(([id, quantity]) => <li key={id}>{quantity} × {itemName(t, known[id])}</li>)}{more > 0 && <li>{t('and {count} more', { count: more })}</li>}</ul>}
        </div>
        <div className={styles.actions}>
          {adding === order.id
            ? <div role="group" aria-labelledby={`full-${order.id}`} className={styles.full}><p id={`full-${order.id}`}>{t('Your cart already has products.')}</p><button type="button" autoFocus className="button button-outline" onClick={() => again(order, 'add')}>{t('Add to my cart')}</button><button type="button" className="button button-outline" onClick={() => again(order, 'replace')}>{t('Replace my cart')}</button></div>
            : <button type="button" className="button button-primary" aria-label={`${order.reference ? t('Order again') : t('Add to cart')}: ${title}`} onClick={() => again(order)}>{order.reference ? t('Order again') : t('Add to cart')}<ArrowIcon/></button>}
          {asking === order.id
            ? <span><button type="button" className="text-link" onClick={() => { setAsking(''); removeOrder(order.id); }}>{t('Yes, remove it')}</button><button type="button" className="text-link" onClick={() => setAsking('')}>{t('Keep it')}</button></span>
            : <>{order.reference && <Link className="text-link" href={`/report-problem?order=${encodeURIComponent(order.reference)}`} aria-label={t('Report a problem with {name}', { name: title })}>{t('Report a problem')}</Link>}<button type="button" className="text-link" aria-label={t('Remove {name}', { name: title })} onClick={() => setAsking(order.id)}>{t('Remove')}</button></>}
        </div>
      </li>;
    })}</ul>
  </>;
}
