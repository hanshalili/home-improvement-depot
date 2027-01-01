'use client';
import { useT } from '@/components/language';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { isShopifyAddress } from '@/lib/checkout';
import type { Estimate } from '@/lib/checkout';
import { sendForm } from '@/lib/problem-report';
import { RECEIVE_OPTIONS } from '@/lib/quote';
import type { Receive } from '@/lib/quote';
import { cartTotals, formatMoney } from '@/lib/shop';
import { ArrowIcon } from './icons';
import styles from './shop.module.css';
import type { CartState } from './use-cart';

const RECEIPT_KEY = 'hidepot-checkout';
function keepReceipt(receipt: string | null) { try { if (receipt) localStorage.setItem(RECEIPT_KEY, receipt); else localStorage.removeItem(RECEIPT_KEY); } catch { /* The customer still gets Shopify's own confirmation. */ } }

async function send<T>(url: string, body: unknown): Promise<T> {
  const response = await sendForm(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

/** After a visit to the payment page, asks whether the order was paid. Coming back alone never counts as paying. */
export function usePaidOrder(onPaid: (orderName: string) => void) {
  useEffect(() => {
    let gone = false;
    async function look() {
      let receipt = '';
      try { receipt = localStorage.getItem(RECEIPT_KEY) || ''; } catch { /* Nothing was kept. */ }
      if (!receipt) return;
      try {
        const { paid, orderName } = await send<{ paid: boolean; orderName: string }>('/api/checkout/status', { receipt });
        if (paid && !gone) { keepReceipt(null); onPaid(orderName); }
      } catch (error) { if ([404, 422].includes((error as { status?: number }).status ?? 0)) keepReceipt(null); }
    }
    void look();
    window.addEventListener('pageshow', look);
    return () => { gone = true; window.removeEventListener('pageshow', look); };
  }, [onPaid]);
}

/** Delivery, tax and the button that opens the payment page. Only shown for a cart that can be paid for right away. */
export function CheckoutBox({ cart }: { cart: CartState }) {
  const t = useT();
  const [receive, setReceive] = useState<Receive>('delivery');
  const [known, setKnown] = useState<{ cart: string; estimate: Estimate } | null>(null);
  const [busy, setBusy] = useState<'estimate' | 'checkout' | null>(null);
  const [error, setError] = useState('');
  const items = Object.fromEntries(cart.lines.map(({ item, quantity }) => [item.id, quantity]));
  const shownTotalCents = cartTotals(cart.lines.map(({ item, quantity }) => ({ price: item.price, quantity }))).totalCents;
  // An estimate belongs to one exact cart. Any change takes it away, so an old total is never shown.
  const now = JSON.stringify([items, receive, shownTotalCents]);
  const estimate = known?.cart === now ? known.estimate : null;
  useEffect(() => { const back = () => setBusy(null); window.addEventListener('pageshow', back); return () => window.removeEventListener('pageshow', back); }, []);
  function failed(problem: unknown) {
    const { message, status } = problem as { message?: string; status?: number };
    setError(status && message ? t(message) : t('We could not connect. Please try again.'));
    if (status === 409) cart.reload();
  }
  async function work(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const zip = String(new FormData(event.currentTarget).get('zip') || '').trim();
    setBusy('estimate'); setError('');
    try { setKnown({ cart: now, estimate: await send<Estimate>('/api/checkout/estimate', { items, receive, zip: receive === 'pickup' ? '' : zip }) }); }
    catch (problem) { failed(problem); }
    finally { setBusy(null); }
  }
  async function pay() {
    setBusy('checkout'); setError('');
    try {
      const { url, receipt } = await send<{ url: string; receipt: string }>('/api/checkout', { items, receive, shownTotalCents });
      if (!isShopifyAddress(url)) throw new Error();
      keepReceipt(receipt);
      window.location.assign(url);
    } catch (problem) { failed(problem); setBusy(null); }
  }
  const nowhere = estimate?.deliveryCents === null;
  return <div className={styles.checkout}>
    <form onSubmit={work} aria-label={t('Delivery and tax')}>
      <fieldset className={styles.receive} disabled={busy !== null}><legend>{t('How would you like to get it?')}</legend>{Object.entries(RECEIVE_OPTIONS).map(([value, label]) => <label key={value}><input type="radio" name="get" value={value} checked={receive === value} onChange={() => { setReceive(value as Receive); setError(''); }}/>{t(label)}</label>)}</fieldset>
      <div className={styles.zip}>{receive === 'delivery' && <label className="field"><span>{t('ZIP code')}</span><input name="zip" inputMode="numeric" autoComplete="postal-code" required pattern="[0-9]{5}" maxLength={5} title={t('Enter a 5-digit ZIP code.')} onChange={() => setKnown(null)}/></label>}<button className="button button-outline" disabled={busy !== null || cart.loading}>{busy === 'estimate' ? t('Working it out…') : receive === 'delivery' ? t('See delivery and tax') : t('See tax')}</button></div>
    </form>
    <div aria-live="polite">{estimate && (nowhere ? <p className={styles.small}>{t('We have no delivery price for that ZIP code. Choose pickup, or ask for a quote below.')}</p> : <dl className={styles.specs}>
      <div><dt>{receive === 'pickup' ? t('Pick up at the showroom') : t('Delivery')}{estimate.deliveryName && ` (${estimate.deliveryName})`}</dt><dd>{estimate.deliveryCents ? formatMoney(estimate.deliveryCents) : t('Free')}</dd></div>
      <div><dt>{t('Estimated tax')}</dt><dd>{formatMoney(estimate.taxCents)}</dd></div>
      <div className={styles.grand}><dt>{t('Estimated total')}</dt><dd>{formatMoney(estimate.totalCents)}</dd></div>
    </dl>)}</div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <button type="button" className="button button-primary" disabled={busy !== null || cart.loading || nowhere} onClick={pay}>{busy === 'checkout' ? t('Opening the payment page…') : t('Check out')}<ArrowIcon/></button>
    <p className={styles.small}>{t('You pay on a secure Shopify page. No account needed.')}</p>
    <p className={`${styles.small} ${styles.sample}`}>{t('Test checkout: no real money is taken.')}</p>
  </div>;
}
