'use client';
import { sendForm } from '@/lib/problem-report';
import { useT } from '@/components/language';
import { showMissing } from '@/lib/show-missing';
import { newRequestKey } from '@/lib/request-key';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CART_GLANCE, PLACES } from '@/lib/cart-glance';
import { extrasFor, MAX_JOB, RECEIVE_OPTIONS } from '@/lib/quote';
import type { Extra, Receive } from '@/lib/quote';
import { cartTotals } from '@/lib/shop';
import { CheckoutBox, usePaidOrder } from './checkout-box';
import { CartLines, CartMessages, CartTotals } from './cart-lines';
import { EmailField } from './email-field';
import { ArrowIcon, CheckIcon } from './icons';
import { OrderSteps } from './order-steps';
import { RecentlyViewed } from './recently-viewed';
import { OrderCheck } from './order-check';
import type { CheckedContact } from './order-check';
import styles from './shop.module.css';
import { clearCart, forgetTakenOut, readCart, useCartLines } from './use-cart';
import { saveOrder } from './use-orders';
import type { CartState } from './use-cart';

type Sent = { reference: string; message: string };

function QuoteForm({ cart, promise, onSent }: { cart: CartState; promise: string; onSent: (sent: Sent, job: string) => void }) {
  const t = useT();
  const [receive, setReceive] = useState<Receive>('delivery');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<Record<string, string[]>>({});
  // The same request keeps the same key, so pressing Send again after a lost connection cannot send it twice.
  const sending = useRef({ body: '', key: '' });
  const [checking, setChecking] = useState<(CheckedContact & { website: string; consent: boolean }) | null>(null);
  const [extras, setExtras] = useState<Extra[]>([]);
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setError(''); setProblems({});
    setChecking({ name: data.name, email: data.email, phone: data.phone, receive, address: data.address || '', job: data.job, notes: data.notes, website: data.website, consent: data.consent === 'on' });
  }
  async function send() {
    if (pending || !checking) return;
    const offered = extrasFor(cart.lines.map(({ item }) => item));
    const body = JSON.stringify({
      ...checking, extras: extras.filter((extra) => offered.includes(extra)),
      items: Object.fromEntries(cart.lines.map(({ item, quantity }) => [item.id, quantity])),
      shownTotalCents: cartTotals(cart.lines.map(({ item, quantity }) => ({ price: item.price, quantity }))).totalCents,
    });
    if (sending.current.body !== body) sending.current = { body, key: newRequestKey() };
    setPending(true); setError(''); setProblems({});
    try {
      const response = await sendForm('/api/quotes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sending.current.key }, body });
      const result = await response.json();
      if (response.ok) { onSent(result, checking.job); return; }
      setError(result.error ? t(result.error) : t('We could not send your request. Please try again.'));
      setProblems(result.fieldErrors || {});
      // A problem with the details or the cart is fixed on the page behind.
      if (response.status === 422 || response.status === 409) setChecking(null);
      if (response.status === 409) cart.reload();
    } catch { setError(t('We could not connect, so your request may not have been sent. Please try again or call (760) 688-4868.')); }
    finally { setPending(false); }
  }
  const problem = (name: string) => problems[name]?.[0] && <span className="field-error" id={`quote-${name}-error`}>{t(problems[name][0])}</span>;
  const invalid = (name: string) => problems[name] ? { 'aria-invalid': true, 'aria-describedby': `quote-${name}-error` } : {};
  const { customer } = cart;
  return <><form className={styles.quoteForm} onSubmit={check} onInvalidCapture={showMissing} aria-label={t('Request a quote')}>
    <h2>{t('Request your quote')}</h2>
    <p>{t('No payment now. Our team confirms prices, availability and delivery with you first.')}{promise && <strong> {promise}</strong>}</p>
    <div className="form-two-columns">
      <label className="field"><span>{t('Your name')}</span><input name="name" autoComplete="name" required minLength={2} maxLength={120} defaultValue={customer?.name} {...invalid('name')}/>{problem('name')}</label>
      <EmailField label={t('Email address')} defaultValue={customer?.email} error={problems.email?.[0]}/>
    </div>
    <label className="field"><span>{t('Phone number')} <span className="optional">{t('(optional)')}</span></span><input name="phone" type="tel" autoComplete="tel" maxLength={40} defaultValue={customer?.phone} {...invalid('phone')}/>{problem('phone')}</label>
    <fieldset className={styles.receive}><legend>{t('How would you like to get it?')}</legend>{Object.entries(RECEIVE_OPTIONS).map(([value, label]) => <label key={value}><input type="radio" name="receive" value={value} checked={receive === value} onChange={() => setReceive(value as Receive)}/>{t(label)}</label>)}</fieldset>
    {receive === 'delivery' && <label className="field"><span>{t('Delivery address, or city and ZIP code')}</span><input name="address" autoComplete="street-address" required minLength={5} maxLength={300} {...invalid('address')}/>{problem('address')}</label>}
    <label className="field"><span>{t('Job name or PO number')} <span className="optional">{t('(optional)')}</span></span><input name="job" maxLength={MAX_JOB} autoComplete="off" {...invalid('job')}/>{problem('job')}</label>
    <label className="field"><span>{t('Notes for our team')} <span className="optional">{t('(optional)')}</span></span><textarea name="notes" rows={4} maxLength={3000} {...invalid('notes')}/>{problem('notes')}</label>
    <div className="honeypot" aria-hidden="true"><label>{t('Leave this field empty')}<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
    <label className="consent-field"><input type="checkbox" name="consent" required/><span>{t('I agree that Home Improvement Depot may use these details to respond to my request.')} <Link href="/privacy">{t('Read our privacy information.')}</Link></span></label>
    {problem('consent')}
    {error && <div className="form-error" role="alert">{error}</div>}
    <button className="button button-primary" disabled={!cart.lines.length || cart.loading}>{t('Check my order')}<ArrowIcon/></button>
    <p className={styles.small}>{t('You will see everything once more before it is sent.')}</p>
  </form>
  {checking && <OrderCheck cart={cart} contact={checking} extras={extras} onExtras={setExtras} pending={pending} error={error} onSend={send} onClose={() => setChecking(null)}/>}</>;
}

/** Keeps this cart under a job name, for people who work on several jobs at once. */
function SaveCart() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState('');
  const [savedName, setSavedName] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('job') || '').trim();
    if (!name) return;
    const saved = saveOrder(name, readCart());
    setResult(saved ? 'saved' : 'refused'); setSavedName(name);
    if (saved) setOpen(false);
  }
  return <div className={styles.saveCart}>
    <p role="status">{result === 'saved' ? <>{t('Saved as {name}.', { name: savedName })} <Link href="/orders">{t('See your saved orders')}</Link></> : result && t('This browser does not allow saving. Try a normal window instead of a private one.')}</p>
    {open ? <form onSubmit={save} aria-label={t('Save this cart')}><label className="field"><span>{t('Save it as')}</span><input name="job" required autoFocus maxLength={MAX_JOB} autoComplete="off" placeholder={t('Job name or PO number')}/></label><button className="button button-primary">{t('Save cart')}</button></form>
      : <button type="button" className="text-link" onClick={() => { setResult(''); setOpen(true); }}>{t('Save this cart for later')}</button>}
  </div>;
}

function EmptyCart() {
  const t = useT();
  return <div className="empty-state"><h2>{t('Your cart is empty.')}</h2><Link href="/products" className="button button-primary">{t('Shop all products')} <ArrowIcon/></Link><div className="button-row"><Link href="/order" className="text-link">{t('Order by code')}</Link><Link href="/send-list" className="text-link">{t('Send us your list')}</Link><Link href="/orders" className="text-link">{t('Saved orders')}</Link></div></div>;
}

type Shown = Pick<CartState, 'lines' | 'waiting' | 'customer' | 'checked' | 'failed' | 'loading' | 'removed' | 'reload'>;
function FullCart({ cart, accounts, checkout, children }: { cart: Shown; accounts: boolean; checkout?: ReactNode; children?: ReactNode }) {
  const t = useT();
  return <>{!checkout && <OrderSteps at={2}/>}<CartMessages cart={cart}/>{cart.lines.length + cart.waiting.length > 0 && <div className={styles.cart}>
    <h2 className="sr-only">{t('Products in your cart')}</h2>
    <CartLines lines={cart.lines} waiting={cart.waiting}/>
    <aside className={`${styles.box} ${styles.totals}`} aria-label={t('Order summary')}><h2>{t('Summary')}</h2><CartTotals lines={cart.lines} customer={cart.customer} waiting={cart.waiting.length > 0}/>{!checkout && <p className={styles.small}>{t('Tax and delivery are not included.')}</p>}{accounts && cart.checked && !cart.customer && <p className={styles.small}><Link href="/account">{t('Sign in')}</Link> {t('to see your own prices.')}</p>}{checkout}<SaveCart/></aside>
    {children}
  </div>}</>;
}

/** Only this browser knows what is in the cart, so the page comes with both answers. A line of code inside it shows the right one at once, before the rest of the page runs. */
const GUESS: Shown = { lines: [], waiting: Array.from({ length: PLACES }, (_, index) => `place-${index}`), customer: null, checked: false, failed: false, loading: true, removed: 0, reload: () => {} };
function UnreadCart({ accounts, nonce }: { accounts: boolean; nonce?: string }) {
  const t = useT();
  return <div className={styles.unread} suppressHydrationWarning>
    <script nonce={nonce} dangerouslySetInnerHTML={{ __html: CART_GLANCE }}/>
    <div data-when="empty"><EmptyCart/></div>
    <div data-when="full"><FullCart cart={GUESS} accounts={accounts}/></div>
    <p className={styles.opening} role="status">{t('Loading your cart…')}</p>
  </div>;
}

export function CartView({ accounts, promise, reviewUrl = null, nonce }: { accounts: boolean; promise: string; reviewUrl?: string | null; nonce?: string }) {
  const t = useT();
  const cart = useCartLines();
  const [sent, setSent] = useState<Sent | null>(null);
  const [paid, setPaid] = useState('');
  const [asking, setAsking] = useState(false);
  const done = useRef<HTMLDivElement>(null);
  usePaidOrder(useCallback((orderName: string) => { clearCart(); setPaid(orderName); }, []));
  useEffect(() => forgetTakenOut, []);
  useEffect(() => { if (sent || paid) { done.current?.focus({ preventScroll: true }); done.current?.scrollIntoView({ block: 'start' }); } }, [sent, paid]);
  if (sent) return <div className="request-success" ref={done} tabIndex={-1}><OrderSteps at={4}/><span className="success-icon pulse"><CheckIcon/></span><h2>{t('Your quote request is in.')}</h2><p>{t(sent.message)}{promise && ` ${promise}`}</p><div className="request-reference"><span>{t('Your reference')}</span><strong>{sent.reference}</strong></div><h3>{t('What happens next')}</h3><ol className={styles.next}><li>{t('Our team checks your sizes, prices and availability.')}</li><li>{t('We contact you with your quote.')}</li><li>{t('You decide. Nothing is charged before you say yes.')}</li></ol>{reviewUrl && <p><a className="text-link" href={reviewUrl} target="_blank" rel="noopener noreferrer">{t('Leave us a Google review')} ↗</a></p>}<div className="button-row"><Link href="/products" className="button button-primary">{t('Keep shopping')} <ArrowIcon/></Link><Link href="/orders" className="text-link">{t('See your saved orders')}</Link><a href="tel:+17606884868" className="text-link">{t('Call the showroom')}</a></div></div>;
  if (paid) return <div className="request-success" ref={done} tabIndex={-1}><span className="success-icon pulse"><CheckIcon/></span><h2>{t('Thank you. Your order is paid.')}</h2><p>{t('Shopify emails your receipt. Our team will contact you about pickup or delivery.')}</p><div className="request-reference"><span>{t('Your order number')}</span><strong>{paid}</strong></div><div className="button-row"><Link href="/products" className="button button-primary">{t('Keep shopping')} <ArrowIcon/></Link><a href="tel:+17606884868" className="text-link">{t('Call the showroom')}</a></div></div>;
  if (!cart.read) return <UnreadCart accounts={accounts} nonce={nonce}/>;
  if (cart.empty) return <><CartMessages cart={cart}/><CartLines lines={cart.lines}/><EmptyCart/><RecentlyViewed/></>;
  return <FullCart cart={cart} accounts={accounts} checkout={cart.payable && <CheckoutBox cart={cart}/>}>
    {cart.payable && !asking && <p className={styles.askInstead}>{t('Need advice, or ordering for a whole project?')} <button type="button" className="text-link" onClick={() => setAsking(true)}>{t('Ask for a quote instead')}</button></p>}
    {/* The account's name and email fill the form, so it waits for them. */}
    {cart.checked && cart.lines.length > 0 && (asking || !cart.payable) && <QuoteForm cart={cart} promise={promise} onSent={(result, job) => { saveOrder(job, readCart(), result.reference); setSent(result); clearCart(); }}/>}
  </FullCart>;
}
