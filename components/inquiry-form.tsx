'use client';
import { productName } from '@/lib/names';
import { sendForm } from '@/lib/problem-report';
import { useT } from '@/components/language';
import { showMissing, showRefused } from '@/lib/show-missing';
import { newRequestKey } from '@/lib/request-key';
import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { InquiryInput, Product } from '@/lib/types';
import { EmailField, PhoneField } from './contact-fields';
import { ArrowIcon, CheckIcon, CloseIcon } from './icons';
import { useQuote } from './quote-provider';
import { QuantityField } from './quantity-field';
import { forgetForm, useKeptForm } from './use-kept-form';
import { ROOMS, TIMELINES } from '@/lib/project-options';

/** With the shop on, products go through the cart, so this form is only about the project. */
export function InquiryForm({ products, shop, promise, defaultType = 'quote' }: { products: Product[]; shop: boolean; promise: string; defaultType?: InquiryInput['type'] }) {
  const t = useT();
  const { ids: saved, quantities, setQuantity, remove, clear } = useQuote();
  const ids = shop ? [] : saved;
  const selected = products.filter((product) => ids.includes(product.id)).map((product) => ({ ...product, name: productName(t, product.name) }));
  const unavailable = ids.length - selected.length;
  const [type, setType] = useState<InquiryInput['type']>(defaultType);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [success, setSuccess] = useState<{ reference: string; message: string } | null>(null);
  const idempotency = useRef('');
  const formId = useId();
  const headingRef = useRef<HTMLDivElement>(null), formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { if (Object.keys(fieldErrors).length) showRefused(formRef.current); }, [fieldErrors]);
  // A link that asks for an appointment opens that form, whatever was chosen on the others.
  const formName = `project ${defaultType}`;
  useKeptForm(formRef, formName);
  const [{ today, latestDate }] = useState(() => { const start = new Date(); return { today: start.toISOString().slice(0, 10), latestDate: new Date(start.getTime() + 366 * 86400000).toISOString().slice(0, 10) }; });
  useEffect(() => { if (success) { headingRef.current?.focus({ preventScroll: true }); headingRef.current?.scrollIntoView({ block: 'start' }); } }, [success]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const payload: InquiryInput = { name: String(data.get('name') || '').trim(), email: String(data.get('email') || '').trim(), phone: String(data.get('phone') || '').trim(), message: String(data.get('message') || '').trim(), type, productIds: selected.map((product) => product.id), quantities: Object.fromEntries(selected.map((product) => [product.id, quantities[product.id]])), project: type === 'general' ? undefined : { room: String(data.get('room') || '') || undefined, size: String(data.get('size') || '').trim() || undefined, timeline: String(data.get('timeline') || '') || undefined }, preferredDate: type === 'appointment' && data.get('preferredDate') ? String(data.get('preferredDate')) : undefined, consent: data.get('consent') === 'on', website: String(data.get('website') || '') };
    setPending(true); setError(''); setFieldErrors({});
    if (!idempotency.current) idempotency.current = newRequestKey();
    try {
      const response = await sendForm('/api/inquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotency.current }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ? t(result.error) : t('We couldn’t save your request. Please try again.')); setFieldErrors(result.fieldErrors || {}); if (response.status === 422 || response.status === 400) idempotency.current = ''; return; }
      forgetForm(formName); setSuccess({ reference: result.reference, message: result.message }); clear();
    } catch { setError(t('We couldn’t connect. Your request has not been confirmed. Please try again or call (760) 688-4868.')); }
    finally { setPending(false); }
  }
  function fieldError(name: string) { return fieldErrors[name]?.length ? <span className="field-error" id={`${formId}-${name}-error`}>{t(fieldErrors[name][0])}</span> : null; }
  if (success) return <div className="request-success" ref={headingRef} tabIndex={-1}><span className="success-icon"><CheckIcon/></span><h2>{t('Consider it')}<br/>{t('a conversation started.')}</h2><p>{t(success.message)}{type === 'quote' && promise && ` ${promise}`}</p><div className="request-reference"><span>{t('Your request reference')}</span><strong>{success.reference}</strong></div><p className="muted">{t('Your request has been saved. Appointment dates remain subject to confirmation by the showroom team.')}</p><div className="button-row"><Link href="/products" className="button button-primary">{t('Keep exploring')} <ArrowIcon/></Link><a href="tel:+17606884868" className="text-link">{t('Call the showroom')}</a></div></div>;
  return <div className="inquiry-layout"><aside className="quote-summary"><h2>{selected.length ? t('A selection with possibility.') : t('Room for your ideas.')}</h2>{selected.length > 0 ? <><p>{selected.length === 1 ? t('1 piece that caught your eye. We’ll help you bring them together.') : t('{count} pieces that caught your eye. We’ll help you bring them together.', { count: selected.length })}</p><ul className="quote-product-list">{selected.map((product) => <li key={product.id}><div className="quote-product-image"><SiteImage src={product.images[0]} alt={product.name} fill sizes="90px"/></div><div><span className="kind">{t(product.categoryName)}</span><Link href={`/products/${product.slug}`}>{product.name}</Link><QuantityField name={product.name} value={quantities[product.id]} onChange={(quantity) => { setQuantity(product.id, quantity); idempotency.current = ''; }}/></div><button type="button" className="icon-button" aria-label={t('Remove {name} from selection', { name: product.name })} onClick={() => { remove(product.id); idempotency.current = ''; }}><CloseIcon/></button></li>)}</ul></> : <p>{t('You don’t need to have it all figured out. Tell us what you have in mind, or')} {shop ? <>{t('add products to')} <Link href="/cart" className="inline-link">{t('your cart')}</Link> {t('and ask for a quote there')}</> : t('explore the collections and save a few favorites')}.</p>}{unavailable > 0 && <p className="notice">{unavailable === 1 ? t('1 previously saved product is currently unavailable and won’t be included. Ask our team about alternatives.') : t('{count} previously saved products are currently unavailable and won’t be included. Ask our team about alternatives.', { count: unavailable })}</p>}<Link href="/products" className="text-link">{selected.length ? t('Find a few more favorites') : t('Explore the collections')} <ArrowIcon/></Link><div className="quote-help"><p>{t('Prefer a real conversation?')}</p><a href="tel:+17606884868">(760) 688-4868 <ArrowIcon/></a><span>{t('Or visit us at 3751 S Dogwood Rd,')}<br/>{t('El Centro, California.')}</span></div></aside><form ref={formRef} onInvalidCapture={showMissing} className="inquiry-form" onSubmit={submit} onChange={() => { if (!pending) idempotency.current = ''; }}><h2>{t('Tell us about')}<br/>{t('your space.')}</h2><label className="field"><span>{t('How can we help?')}</span><select name="type" defaultValue={defaultType} onChange={(event) => setType(event.target.value as InquiryInput['type'])}><option value="quote">{t('I’d like a project quote')}</option><option value="appointment">{t('I’d like a design appointment')}</option><option value="general">{t('I have a question')}</option></select></label><div className="form-two-columns"><label className="field"><span>{t('Your name')} <span aria-hidden="true">*</span></span><input name="name" autoComplete="name" required minLength={2} maxLength={120} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? `${formId}-name-error` : undefined}/>{fieldError('name')}</label><EmailField label={<>{t('Email address')} <span aria-hidden="true">*</span></>} error={fieldErrors.email?.[0]}/></div><div className="form-two-columns"><PhoneField error={fieldErrors.phone?.[0]}/>{type === 'appointment' && <label className="field"><span>{t('Preferred date')} <span className="optional">{t('(optional)')}</span></span><input type="date" name="preferredDate" min={today} max={latestDate} aria-describedby={`${formId}-date-help`} aria-invalid={Boolean(fieldErrors.preferredDate)}/>{fieldError('preferredDate')}<span className="field-help" id={`${formId}-date-help`}>{t('A request only. Our team will confirm availability.')}</span></label>}</div>{type !== 'general' && <><div className="form-two-columns"><label className="field"><span>{t('Which space?')} <span className="optional">{t('(optional)')}</span></span><select name="room" defaultValue=""><option value="">{t('Choose a space')}</option>{ROOMS.map((room) => <option key={room} value={room}>{t(room)}</option>)}</select></label><label className="field"><span>{t('When would you like to start?')} <span className="optional">{t('(optional)')}</span></span><select name="timeline" defaultValue=""><option value="">{t('Choose a timeline')}</option>{TIMELINES.map((timeline) => <option key={timeline} value={timeline}>{t(timeline)}</option>)}</select></label></div><label className="field"><span>{t('Approximate size')} <span className="optional">{t('(optional)')}</span></span><input name="size" maxLength={200} placeholder={t('For example, 10 × 12 feet')}/>{fieldError('project')}</label></>}<label className="field"><span>{t('A little about your project')} <span aria-hidden="true">*</span></span><textarea name="message" rows={5} minLength={10} maxLength={5000} required placeholder={t('Your room, ideas, measurements, timeline… wherever you’re starting, we’re happy to help.')} aria-invalid={Boolean(fieldErrors.message)} aria-describedby={fieldErrors.message ? `${formId}-message-error` : undefined}/>{fieldError('message')}</label><div className="honeypot" aria-hidden="true"><label>{t('Leave this field empty')}<input name="website" tabIndex={-1} autoComplete="off"/></label></div><label className="consent-field"><input type="checkbox" name="consent" required/><span>{t('I agree that Home Improvement Depot may use these details to respond to my request.')} <Link href="/privacy">{t('Read our privacy information.')}</Link></span></label>{fieldError('consent')}{type === 'quote' && promise && <p><strong>{promise}</strong></p>}{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-primary" type="submit" disabled={pending}>{pending ? t('Saving your request…') : type === 'appointment' ? t('Request a design appointment') : t('Send your request')}<ArrowIcon/></button><p className="form-footnote">{t('No payment required. No appointment is confirmed until our team contacts you.')}</p></form></div>;
}
