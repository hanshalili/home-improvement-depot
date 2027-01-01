'use client';
import { useT } from '@/components/language';
import { useEffect, useId, useRef, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { validEmail } from '@/lib/email-address';
import { validPhone } from '@/lib/phone-number';

interface Checked { /** What the server answered. */ error?: string; defaultValue?: string }

/** Says so right under the box when what was typed cannot be right, as soon as the customer leaves it. */
function CheckedField({ label, valid, sentence, error, ...box }: Checked & { label: ReactNode; valid: (text: string) => boolean; sentence: string } & InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(false);
  // The browser itself accepts "test@bad", so the form is told not to. Any other note on the box is not ours to take away.
  const check = (field: HTMLInputElement) => { const text = field.value.trim(), bad = Boolean(text) && !valid(text); if (bad || field.validationMessage === sentence) field.setCustomValidity(bad ? sentence : ''); return bad; };
  useEffect(() => { if (input.current) check(input.current); });
  const message = wrong ? sentence : error && t(error);
  return <label className="field"><span>{label}</span>
    <input ref={input} {...box} aria-invalid={message ? true : undefined} aria-describedby={message ? id : undefined}
      onInput={(event) => { if (!check(event.currentTarget)) setWrong(false); }} onBlur={(event) => setWrong(check(event.currentTarget))} onInvalid={(event) => setWrong(check(event.currentTarget))}/>
    {message && <span className="field-error" id={id}>{message}</span>}
  </label>;
}

export function EmailField({ label, ...box }: Checked & { label: ReactNode }) {
  const t = useT();
  return <CheckedField {...box} label={label} valid={validEmail} sentence={t('Enter a valid email address.')} name="email" type="email" autoComplete="email" required maxLength={254}/>;
}

export function PhoneField(box: Checked) {
  const t = useT();
  return <CheckedField {...box} label={<>{t('Phone number')} <span className="optional">{t('(optional)')}</span></>} valid={validPhone} sentence={t('Enter a full phone number, or leave it empty.')} name="phone" type="tel" autoComplete="tel" maxLength={40}/>;
}
