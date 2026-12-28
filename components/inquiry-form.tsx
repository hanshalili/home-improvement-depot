'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { InquiryInput, Product } from '@/lib/types';
import { ArrowIcon, CheckIcon, CloseIcon } from './icons';
import { useQuote } from './quote-provider';
export function InquiryForm({ products, defaultType = 'quote' }: { products: Product[]; defaultType?: InquiryInput['type'] }) {
  const { ids, remove, clear } = useQuote();
  const selected = products.filter((product) => ids.includes(product.id));
  const unavailable = ids.length - selected.length;
  const [type, setType] = useState<InquiryInput['type']>(defaultType);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [success, setSuccess] = useState<{ reference: string; message: string } | null>(null);
  const idempotency = useRef('');
  const formId = useId();
  const headingRef = useRef<HTMLDivElement>(null);
  const [{ today, latestDate }] = useState(() => { const start = new Date(); return { today: start.toISOString().slice(0, 10), latestDate: new Date(start.getTime() + 366 * 86400000).toISOString().slice(0, 10) }; });
  useEffect(() => { if (success) headingRef.current?.focus(); }, [success]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const payload: InquiryInput = { name: String(data.get('name') || '').trim(), email: String(data.get('email') || '').trim(), phone: String(data.get('phone') || '').trim(), message: String(data.get('message') || '').trim(), type, productIds: selected.map((product) => product.id), preferredDate: type === 'appointment' && data.get('preferredDate') ? String(data.get('preferredDate')) : undefined, consent: data.get('consent') === 'on', website: String(data.get('website') || '') };
    setPending(true); setError(''); setFieldErrors({});
    if (!idempotency.current) idempotency.current = crypto.randomUUID();
    try {
      const response = await fetch('/api/inquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotency.current }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) { setError(result.error || 'We couldn’t save your request. Please try again.'); setFieldErrors(result.fieldErrors || {}); if (response.status === 422 || response.status === 400) idempotency.current = ''; return; }
      setSuccess({ reference: result.reference, message: result.message }); clear();
    } catch { setError('We couldn’t connect. Your request has not been confirmed. Please try again or call (760) 688-4868.'); }
    finally { setPending(false); }
  }
  function fieldError(name: string) { return fieldErrors[name]?.length ? <span className="field-error" id={`${formId}-${name}-error`}>{fieldErrors[name][0]}</span> : null; }
  if (success) return <div className="request-success" ref={headingRef} tabIndex={-1}><span className="success-icon"><CheckIcon/></span><p className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</p><h2>Consider it<br/>a conversation started.</h2><p>{success.message}</p><div className="request-reference"><span>YOUR REQUEST REFERENCE</span><strong>{success.reference}</strong></div><p className="muted">Your request has been saved. Appointment dates remain subject to confirmation by the showroom team.</p><div className="button-row"><Link href="/products" className="button button-dark">Keep exploring <ArrowIcon/></Link><a href="tel:+17606884868" className="text-link">Call the showroom</a></div></div>;
  return <div className="inquiry-layout"><aside className="quote-summary"><p className="eyebrow">YOUR STARTING POINT</p><h2>{selected.length ? 'A selection with possibility.' : 'Room for your ideas.'}</h2>{selected.length > 0 ? <><p>{selected.length} {selected.length === 1 ? 'piece' : 'pieces'} that caught your eye. We’ll help you bring them together.</p><ul className="quote-product-list">{selected.map((product) => <li key={product.id}><div className="quote-product-image"><Image src={product.images[0]} alt={product.name} fill sizes="90px"/></div><div><span className="eyebrow">{product.categoryName}</span><Link href={`/products/${product.slug}`}>{product.name}</Link></div><button type="button" className="icon-button" aria-label={`Remove ${product.name} from selection`} onClick={() => { remove(product.id); idempotency.current = ''; }}><CloseIcon/></button></li>)}</ul></> : <p>You don’t need to have it all figured out. Tell us what you have in mind, or explore the collections and save a few favorites.</p>}{unavailable > 0 && <p className="notice">{unavailable} previously saved {unavailable === 1 ? 'product is' : 'products are'} currently unavailable and won’t be included. Ask our team about alternatives.</p>}<Link href="/products" className="text-link">{selected.length ? 'Find a few more favorites' : 'Explore the collections'} <ArrowIcon/></Link><div className="quote-help"><p>Prefer a real conversation?</p><a href="tel:+17606884868">(760) 688-4868 <ArrowIcon/></a><span>Or visit us at 3751 S Dogwood Rd,<br/>El Centro, California.</span></div></aside><form className="inquiry-form" onSubmit={submit} onChange={() => { if (!pending) idempotency.current = ''; }}><p className="eyebrow">A FEW DETAILS, TO GET STARTED</p><h2>Tell us about<br/>your space.</h2><label className="field"><span>How can we help?</span><select name="type" value={type} onChange={(event) => setType(event.target.value as InquiryInput['type'])}><option value="quote">I’d like a project quote</option><option value="appointment">I’d like a design appointment</option><option value="general">I have a question</option></select></label><div className="form-two-columns"><label className="field"><span>Your name <span aria-hidden="true">*</span></span><input name="name" autoComplete="name" required minLength={2} maxLength={120} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? `${formId}-name-error` : undefined}/>{fieldError('name')}</label><label className="field"><span>Email address <span aria-hidden="true">*</span></span><input type="email" name="email" autoComplete="email" required maxLength={254} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? `${formId}-email-error` : undefined}/>{fieldError('email')}</label></div><div className="form-two-columns"><label className="field"><span>Phone number <span className="optional">(optional)</span></span><input type="tel" name="phone" autoComplete="tel" maxLength={40} aria-invalid={Boolean(fieldErrors.phone)}/>{fieldError('phone')}</label>{type === 'appointment' && <label className="field"><span>Preferred date <span className="optional">(optional)</span></span><input type="date" name="preferredDate" min={today} max={latestDate} aria-describedby={`${formId}-date-help`} aria-invalid={Boolean(fieldErrors.preferredDate)}/>{fieldError('preferredDate')}<span className="field-help" id={`${formId}-date-help`}>A request only. Our team will confirm availability.</span></label>}</div><label className="field"><span>A little about your project <span aria-hidden="true">*</span></span><textarea name="message" rows={5} minLength={10} maxLength={5000} required placeholder="Your room, ideas, measurements, timeline… wherever you’re starting, we’re happy to help." aria-invalid={Boolean(fieldErrors.message)} aria-describedby={fieldErrors.message ? `${formId}-message-error` : undefined}/>{fieldError('message')}</label><div className="honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off"/></label></div><label className="consent-field"><input type="checkbox" name="consent" required/><span>I agree that Home Improvement Depot may use these details to respond to my request. <Link href="/privacy">Read our privacy information.</Link></span></label>{fieldError('consent')}{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-dark" type="submit" disabled={pending}>{pending ? 'Saving your request…' : type === 'appointment' ? 'Request a design appointment' : 'Send your request'}<ArrowIcon/></button><p className="form-footnote">No payment required. No appointment is confirmed until our team contacts you.</p></form></div>;
}
