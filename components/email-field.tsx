'use client';
import { useT } from '@/components/language';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { validEmail } from '@/lib/email-address';

/** Says so right under the box when an address cannot be right, as soon as the customer leaves it. `error` is what the server answered. */
export function EmailField({ label, defaultValue, error }: { label: ReactNode; defaultValue?: string; error?: string }) {
  const t = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(false);
  const sentence = t('Enter a valid email address.');
  const isWrong = (value: string) => Boolean(value) && !validEmail(value);
  // The browser itself accepts "test@bad", so the form is told not to. Any other note on the box is not ours to take away.
  const check = (field: HTMLInputElement) => { const bad = isWrong(field.value); if (bad || field.validationMessage === sentence) field.setCustomValidity(bad ? sentence : ''); return bad; };
  useEffect(() => { if (input.current) check(input.current); });
  const message = wrong ? sentence : error && t(error);
  return <label className="field"><span>{label}</span>
    <input ref={input} name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={defaultValue} aria-invalid={message ? true : undefined} aria-describedby={message ? id : undefined}
      onChange={(event) => { if (!check(event.target)) setWrong(false); }} onBlur={(event) => setWrong(check(event.target))} onInvalid={(event) => setWrong(check(event.currentTarget))}/>
    {message && <span className="field-error" id={id}>{message}</span>}
  </label>;
}
