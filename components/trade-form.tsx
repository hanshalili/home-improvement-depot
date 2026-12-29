'use client';
import { sendForm } from '@/lib/problem-report';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { newRequestKey } from '@/lib/request-key';
import { TRADE_KINDS } from '@/lib/trade';
import { ArrowIcon } from './icons';

/** Asks for trade prices. The page shows the answer after it is sent. */
export function TradeForm({ phone }: { phone: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState(false);
  const sending = useRef({ body: '', key: '' });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const body = JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    if (sending.current.body !== body) sending.current = { body, key: newRequestKey() };
    setPending(true); setError(''); setProblems({});
    try {
      const response = await sendForm('/api/account/trade', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sending.current.key }, body });
      if (response.ok) { router.refresh(); return; }
      const result = await response.json();
      setError(result.error || 'Please try again.');
      setProblems(result.fieldErrors || {});
    } catch { setError('We could not reach the website. Please try again.'); }
    finally { setPending(false); }
  }
  const problem = (name: string) => problems[name]?.[0] && <span className="field-error" id={`trade-${name}-error`}>{problems[name][0]}</span>;
  const invalid = (name: string) => problems[name] ? { 'aria-invalid': true, 'aria-describedby': `trade-${name}-error` } : {};
  return <form onSubmit={submit} aria-label="Ask for a trade account">
    <h2>Buying for a business?</h2>
    <p>Ask for a trade account. Our team sets your own discount, and every price on the website then shows it.</p>
    <label className="field"><span>Company name</span><input name="company" autoComplete="organization" required minLength={2} maxLength={120} {...invalid('company')}/>{problem('company')}</label>
    <label className="field"><span>What you do</span><select name="kind" required defaultValue="" {...invalid('kind')}><option value="" disabled>Choose one</option>{TRADE_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select>{problem('kind')}</label>
    <label className="field"><span>Phone number</span><input name="phone" type="tel" autoComplete="tel" required minLength={7} maxLength={40} defaultValue={phone} {...invalid('phone')}/>{problem('phone')}</label>
    <label className="field"><span>License number <span className="optional">(optional)</span></span><input name="license" autoComplete="off" maxLength={60} {...invalid('license')}/>{problem('license')}</label>
    {error && <div className="form-error" role="alert">{error}</div>}
    <button className="button button-primary" disabled={pending}>{pending ? 'Sending…' : 'Ask for trade prices'}<ArrowIcon/></button>
  </form>;
}
