'use client';
import { useEffect, useRef } from 'react';
import { extrasFor, orderQuestions, RECEIVE_OPTIONS } from '@/lib/quote';
import type { Extra, Receive } from '@/lib/quote';
import { sizeNote } from '@/lib/requested-size';
import { formatMoney } from '@/lib/shop';
import { CartTotals } from './cart-lines';
import { ArrowIcon, CloseIcon } from './icons';
import styles from './shop.module.css';
import { SiteImage } from './site-image';
import type { CartState } from './use-cart';

export interface CheckedContact { name: string; email: string; phone: string; receive: Receive; address: string; job: string; notes: string }

/** The last look before a request is sent: every code, size, color and quantity, and the small parts people forget. */
export function OrderCheck({ cart, contact, extras, onExtras, pending, error, onSend, onClose }: { cart: CartState; contact: CheckedContact; extras: Extra[]; onExtras: (extras: Extra[]) => void; pending: boolean; error: string; onSend: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    document.documentElement.classList.add('cart-open');
    return () => document.documentElement.classList.remove('cart-open');
  }, []);
  const pieces = cart.lines.reduce((sum, { quantity }) => sum + quantity, 0);
  const items = cart.lines.map(({ item }) => item);
  const offered = extrasFor(items), questions = orderQuestions(items);
  return <dialog ref={dialog} className={`${styles.drawer} ${styles.check}`} aria-labelledby="order-check-title" onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <div className={styles.drawerPanel}>
      <div className={styles.drawerHead}><h2 id="order-check-title">Check your order</h2><button type="button" className="icon-button" aria-label="Go back to your cart" disabled={pending} onClick={() => dialog.current?.close()}><CloseIcon/></button></div>
      <div className={styles.drawerBody}>
        <h3 className={styles.checkHeading}>{pieces} {pieces === 1 ? 'piece' : 'pieces'}</h3>
        {questions.map((question) => <p key={question} className={styles.checkQuestion}>{question}</p>)}
        {offered.length > 0 && <fieldset className={styles.extras}><legend>Did you forget anything?</legend><p>Tick what you need and we will include it in your quote.</p><div>{offered.map((extra) => <label key={extra}><input type="checkbox" checked={extras.includes(extra)} onChange={(event) => onExtras(event.target.checked ? [...extras, extra] : extras.filter((one) => one !== extra))}/>{extra}</label>)}</div></fieldset>}
        <ul className={styles.checkLines}>{cart.lines.map(({ item, quantity }) => <li key={item.id}>
          <span className={styles.checkPhoto}><SiteImage src={item.image} alt="" fill sizes="52px"/></span>
          <div><strong>{item.name}</strong><p>{[item.code && `Code ${item.code}`, sizeNote(item), item.price && `${formatMoney(item.price.priceCents)} each`].filter(Boolean).join(' · ')}</p></div>
          <span className={styles.checkCount}><span className="sr-only">Quantity </span>× {quantity}</span>
        </li>)}</ul>
        <CartTotals lines={cart.lines} customer={cart.customer}/>
        <dl className={styles.specs}>
          <div><dt>Name</dt><dd>{contact.name}</dd></div>
          <div><dt>Email</dt><dd>{contact.email}</dd></div>
          {contact.phone && <div><dt>Phone</dt><dd>{contact.phone}</dd></div>}
          <div><dt>{RECEIVE_OPTIONS[contact.receive]}</dt><dd>{contact.receive === 'delivery' ? contact.address : '3751 S Dogwood Rd, El Centro'}</dd></div>
          {contact.job && <div><dt>Job name or PO number</dt><dd>{contact.job}</dd></div>}
          {contact.notes && <div><dt>Notes</dt><dd>{contact.notes}</dd></div>}
        </dl>
      </div>
      <div className={styles.drawerFoot}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="button" className="button button-primary" disabled={pending || cart.loading || !cart.lines.length} onClick={onSend}>{pending ? 'Sending…' : 'Send quote request'}<ArrowIcon/></button>
        <button type="button" className="text-link" disabled={pending} onClick={() => dialog.current?.close()}>Go back and change something</button>
      </div>
    </div>
  </dialog>;
}
