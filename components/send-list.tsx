'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { photoCanvas } from '@/lib/photo-canvas';
import { newRequestKey } from '@/lib/request-key';
import { showMissing } from '@/lib/show-missing';
import { fileSize, MAX_FILE_BYTES, MAX_FILES } from '@/lib/uploads';
import type { SentFile } from '@/lib/uploads';
import { ArrowIcon, CheckIcon, PlusIcon } from './icons';
import styles from './send-list.module.css';

// Large enough to read small handwriting.
const PHOTO_EDGE = 2400;
const PROBLEMS = ['It arrived damaged', 'Pieces are missing', 'It is the wrong item', 'Something else'];
interface Picked { key: string; name: string; size: number; sent: SentFile | null; problem: string }

async function prepare(file: File): Promise<Blob> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return file;
  const canvas = await photoCanvas(file, PHOTO_EDGE);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('This photo could not be read.')), 'image/jpeg', .85));
}
async function upload(file: File): Promise<SentFile> {
  const body = await prepare(file);
  if (body.size > MAX_FILE_BYTES) throw new Error(`This file is too large. The limit is ${fileSize(MAX_FILE_BYTES)}.`);
  const response = await fetch('/api/uploads', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name.slice(0, 200)) }, body });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'This file could not be added.');
  return result;
}

export function SendList({ name, email, promise, problem: reporting = false, reference = '' }: { name: string; email: string; promise: string; problem?: boolean; reference?: string }) {
  const [files, setFiles] = useState<Picked[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<Record<string, string[]>>({});
  const [sent, setSent] = useState<{ reference: string } | null>(null);
  const sending = useRef({ body: '', key: '' });
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sent) { done.current?.focus({ preventScroll: true }); done.current?.scrollIntoView({ block: 'start' }); } }, [sent]);
  const ready = files.flatMap((file) => file.sent ?? []), waiting = files.some((file) => !file.sent && !file.problem);

  async function add(list: FileList) {
    setError('');
    const chosen = [...list], room = MAX_FILES - files.length;
    if (chosen.length > room) setError(`You can add up to ${MAX_FILES} files.`);
    const picked = chosen.slice(0, room).map((file) => ({ file, key: newRequestKey() }));
    setFiles((now) => [...now, ...picked.map(({ file, key }) => ({ key, name: file.name, size: file.size, sent: null, problem: '' }))]);
    // One at a time, so a phone never holds several large photos at once.
    for (const { file, key } of picked) {
      let change: Partial<Picked>;
      try { const saved = await upload(file); change = { sent: saved, size: saved.size }; }
      catch (problem) { change = { problem: problem instanceof Error && problem.message !== 'Failed to fetch' && problem.message !== 'Load failed' ? problem.message : 'We could not connect. Remove this file and add it again.' }; }
      setFiles((now) => now.map((one) => one.key === key ? { ...one, ...change } : one));
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || waiting) return;
    if (!ready.length && !reporting) { setError('Add at least one photo or PDF.'); return; }
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const notes = data.notes.trim();
    const body = JSON.stringify({ name: data.name, email: data.email, phone: data.phone, message: reporting ? `Problem with an order: ${data.kind}.\nOrder reference: ${data.reference.trim() || 'not given'}\n\n${notes}` : `Please quote the attached list.${notes ? `\n\n${notes}` : ''}`, type: reporting ? 'general' : 'quote', productIds: [], files: ready.map(({ id }) => id), consent: data.consent === 'on', website: data.website });
    if (sending.current.body !== body) sending.current = { body, key: newRequestKey() };
    setPending(true); setError(''); setProblems({});
    try {
      const response = await fetch('/api/inquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sending.current.key }, body });
      const result = await response.json();
      if (response.ok) { setSent(result); return; }
      setError(result.error || `We could not send your ${what}. Please try again.`);
      setProblems(result.fieldErrors || {});
    } catch { setError(`We could not connect, so your ${what} may not have been sent. Please try again or call (760) 688-4868.`); }
    finally { setPending(false); }
  }
  const what = reporting ? 'report' : 'list';
  const problem = (field: string) => problems[field]?.[0] && <span className="field-error" id={`list-${field}-error`}>{problems[field][0]}</span>;
  const invalid = (field: string) => problems[field] ? { 'aria-invalid': true, 'aria-describedby': `list-${field}-error` } : {};

  if (sent) return <div className="request-success" ref={done} tabIndex={-1}><span className="success-icon"><CheckIcon/></span><h2>We have your {what}.</h2><p>{reporting ? 'Our team will look at it and contact you about what happens next.' : <>Our team will read it and contact you with a quote. Nothing is ordered until you agree.{promise && ` ${promise}`}</>}</p><div className="request-reference"><span>YOUR REFERENCE</span><strong>{sent.reference}</strong></div><div className="button-row"><Link href="/products" className="button button-primary">Keep shopping <ArrowIcon/></Link><a href="tel:+17606884868" className="text-link">Call the showroom</a></div></div>;
  return <form className={styles.form} onSubmit={submit} onInvalidCapture={showMissing} aria-label={reporting ? 'Report a problem' : 'Send us your list'}>
    <div className={styles.files}>
      <h2>{reporting ? 'Photos' : 'Your list'}</h2>
      {files.length < MAX_FILES && <label className={styles.pick}>
        <input type="file" accept="image/*,application/pdf" multiple disabled={pending} onChange={(event) => { if (event.target.files?.length) void add(event.target.files); event.target.value = ''; }} aria-describedby="file-help"/>
        <PlusIcon/><strong>Add a photo or PDF</strong><span id="file-help">{reporting && 'Optional. '}Up to {MAX_FILES} files, {fileSize(MAX_FILE_BYTES)} each</span>
      </label>}
      {files.length > 0 && <ul aria-label="Your files">{files.map((file) => <li key={file.key} data-problem={Boolean(file.problem)}>
        <div><strong>{file.name}</strong><p role="status">{file.problem || (file.sent ? `${fileSize(file.size)} · Added` : 'Adding…')}</p></div>
        <button type="button" disabled={pending} aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter(({ key }) => key !== file.key))}>Remove</button>
      </li>)}</ul>}
    </div>
    <div>
      <h2>{reporting ? 'What happened' : 'Your details'}</h2>
      {reporting && <><div className="form-two-columns">
        <label className="field"><span>What is wrong</span><select name="kind" required defaultValue=""><option value="" disabled>Choose one</option>{PROBLEMS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
        <label className="field"><span>Order reference <span className="optional">(optional)</span></span><input name="reference" maxLength={40} autoComplete="off" defaultValue={reference} placeholder="HID-…"/></label>
      </div>
      <label className="field"><span>Tell us what happened</span><textarea name="notes" rows={4} required minLength={10} maxLength={3000} placeholder="Which piece, and what is wrong with it" {...invalid('message')}/>{problem('message')}</label></>}
      <div className="form-two-columns">
        <label className="field"><span>Your name</span><input name="name" autoComplete="name" required minLength={2} maxLength={120} defaultValue={name} {...invalid('name')}/>{problem('name')}</label>
        <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={email} {...invalid('email')}/>{problem('email')}</label>
      </div>
      <label className="field"><span>Phone number <span className="optional">(optional)</span></span><input name="phone" type="tel" autoComplete="tel" maxLength={40} {...invalid('phone')}/>{problem('phone')}</label>
      {!reporting && <label className="field"><span>Anything we should know? <span className="optional">(optional)</span></span><textarea name="notes" rows={4} maxLength={3000} placeholder="For example the cabinet color, and pickup or delivery" {...invalid('message')}/>{problem('message')}</label>}
      <div className="honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
      <label className="consent-field"><input type="checkbox" name="consent" required/><span>I agree that Home Improvement Depot may use these details and files to respond to my request. <Link href="/privacy">Read our privacy information.</Link></span></label>
      {promise && <p className={styles.promise}>{promise}</p>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="button button-primary" disabled={pending || waiting}>{pending ? 'Sending…' : waiting ? 'Adding your files…' : `Send my ${what}`}<ArrowIcon/></button>
    </div>
  </form>;
}
