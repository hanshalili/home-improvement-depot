'use client';
import { useT } from '@/components/language';
import { BoxNote } from './box-note';
import { useEffect, useRef } from 'react';
import { itemName, sizeIn } from '@/lib/names';
import { extrasFor, orderQuestions, pickupNote, RECEIVE_OPTIONS } from '@/lib/quote';
import type { Extra, Receive } from '@/lib/quote';
import { sizeNote } from '@/lib/requested-size';
import { codeLabel, formatMoney } from '@/lib/shop';
import { OrderSteps } from './order-steps';
import { CartTotals } from './cart-lines';
import { ArrowIcon, CloseIcon } from './icons';
import { letGo, slideAway, slideIn } from './panels';
import styles from './shop.module.css';
import { SiteImage } from './site-image';
import type { CartState } from './use-cart';
import { whole } from './whole';

export interface CheckedContact { name: string; email: string; phone: string; receive: Receive; address: string; job: string; notes: string }

/** The last look before a request is sent: every code, size, color and quantity, and the small parts people forget. */
export function OrderCheck({ cart, contact, extras, onExtras, pending, error, onSend, onClose }: { cart: CartState; contact: CheckedContact; extras: Extra[]; onExtras: (extras: Extra[]) => void; pending: boolean; error: string; onSend: () => void; onClose: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { slideIn(dialog.current!); return letGo; }, []);
  const pieces = cart.lines.reduce((sum, { quantity }) => sum + quantity, 0);
  const items = cart.lines.map(({ item }) => item);
  const offered = extrasFor(items), questions = orderQuestions(items, t);
  return <dialog ref={dialog} tabIndex={-1} className={`${styles.drawer} ${styles.check}`} aria-labelledby="order-check-title" onClose={onClose} onCancel={(event) => { event.preventDefault(); if (!pending) slideAway(dialog.current); }}>
    <div className={styles.drawerPanel}>
      <div className={styles.drawerHead}><h2 id="order-check-title">{t('Check your order')}</h2><button type="button" className="icon-button" aria-label={t('Go back to your cart')} disabled={pending} onClick={() => slideAway(dialog.current)}><CloseIcon/></button></div>
      <div className={styles.drawerBody}>
        <OrderSteps at={3}/>
        <h3 className={styles.checkHeading}>{pieces === 1 ? t('1 piece') : t('{count} pieces', { count: pieces })}</h3>
        {questions.map((question) => <p key={question} className={styles.checkQuestion}>{question}</p>)}
        {offered.length > 0 && <fieldset className={styles.extras}><legend>{t('Did you forget anything?')}</legend><p>{t('Tick what you need and we will include it in your quote.')}</p><div>{offered.map((extra) => <label key={extra}><input type="checkbox" checked={extras.includes(extra)} onChange={(event) => onExtras(event.target.checked ? [...extras, extra] : extras.filter((one) => one !== extra))}/>{t(extra)}</label>)}</div></fieldset>}
        <ul className={styles.checkLines}>{cart.lines.map(({ item, quantity }) => <li key={item.id}>
          <span className={styles.checkPhoto} data-fill={item.fills}><SiteImage src={item.image} alt="" fill sizes="52px"/></span>
          <div><strong>{whole(itemName(t, item))}</strong><p>{whole([item.code && `${t(codeLabel(item.category))} ${item.code}`, sizeIn(t, sizeNote(item)), item.price && `${formatMoney(item.price.priceCents)} ${t('each')}`].filter(Boolean).join(' · '))}</p><BoxNote boxes={quantity} box={item.boxSquareFeet}/></div>
          <span className={styles.checkCount}><span className="sr-only">{t('Quantity')} </span>× {quantity}</span>
        </li>)}</ul>
        <CartTotals lines={cart.lines} customer={cart.customer}/>
        <dl className={styles.specs}>
          <div><dt>{t('Name')}</dt><dd>{contact.name}</dd></div>
          <div><dt>{t('Email')}</dt><dd>{contact.email}</dd></div>
          {contact.phone && <div><dt>{t('Phone')}</dt><dd>{contact.phone}</dd></div>}
          <div><dt>{t(RECEIVE_OPTIONS[contact.receive])}</dt><dd>{contact.receive === 'delivery' ? contact.address : '3751 S Dogwood Rd, El Centro'}</dd></div>
          {contact.receive === 'delivery' && pickupNote(items) === 'some' && <div><dt>{t('Countertops')}</dt><dd>{t(RECEIVE_OPTIONS.pickup)}</dd></div>}
          {contact.job && <div><dt>{t('Job name or PO number')}</dt><dd>{contact.job}</dd></div>}
          {contact.notes && <div><dt>{t('Notes')}</dt><dd>{contact.notes}</dd></div>}
        </dl>
      </div>
      <div className={styles.drawerFoot}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="button" className="button button-primary" disabled={pending || cart.loading || !cart.lines.length} onClick={onSend}>{pending ? t('Sending…') : t('Send quote request')}<ArrowIcon/></button>
        <button type="button" className="text-link" disabled={pending} onClick={() => slideAway(dialog.current)}>{t('Go back and change something')}</button>
      </div>
    </div>
  </dialog>;
}
