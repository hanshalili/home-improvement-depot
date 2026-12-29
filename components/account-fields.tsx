'use client';
import { useId, useState } from 'react';
import type { FormEvent, InputHTMLAttributes } from 'react';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/lib/password';
import { useT } from './language';
import styles from './account.module.css';

export interface TestMail { to: string; subject: string; text: string }
export interface AccountAnswer { ok: boolean; status: number; error: string; fieldErrors: Record<string, string[]>; testEmail?: TestMail; unconfirmed?: boolean }

/** Sends one account form. The error is already in the visitor's language. */
export function useAccountSend() {
  const t = useT();
  const [pending, setPending] = useState(false);
  const [answer, setAnswer] = useState<AccountAnswer | null>(null);
  async function send(method: string, path: string, body?: Record<string, unknown>): Promise<AccountAnswer | null> {
    if (pending) return null;
    setPending(true); setAnswer(null);
    let result: AccountAnswer;
    try {
      const response = await fetch(`/api/account${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      const sent = await response.json();
      result = { fieldErrors: {}, ...sent, ok: response.ok, status: response.status, error: response.ok ? '' : t(sent.error || 'Please try again.') };
    } catch { result = { ok: false, status: 0, error: t('We could not reach the website. Please try again.'), fieldErrors: {} }; }
    setAnswer(result); setPending(false);
    return result;
  }
  return { send, pending, answer, problems: answer?.fieldErrors ?? {}, error: answer?.error ?? '' };
}
export type Problems = Record<string, string[]>;
export const formValues = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>; };

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { name: string; label: string; problems?: Problems; help?: string; optional?: boolean };
export function Field({ name, label, problems = {}, help, optional, children, ...input }: FieldProps) {
  const t = useT();
  const id = useId(), problem = problems[name]?.[0];
  const about = [problem && `${id}-error`, help && `${id}-help`].filter(Boolean).join(' ') || undefined;
  return <div className="field"><label htmlFor={id}>{label}{optional && <> <span className="optional">{t('(optional)')}</span></>}</label>
    <div className={styles.input}><input id={id} name={name} aria-invalid={problem ? true : undefined} aria-describedby={about} {...input}/>{children}</div>
    {help && <span className="field-help" id={`${id}-help`}>{help}</span>}
    {problem && <span className="field-error" id={`${id}-error`}>{t(problem)}</span>}
  </div>;
}

export function PasswordField({ fresh, name = 'password', label, problems }: { fresh?: boolean; name?: string; label: string; problems?: Problems }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return <Field name={name} label={label} problems={problems} type={shown ? 'text' : 'password'} required maxLength={PASSWORD_MAX} autoCapitalize="none" spellCheck={false}
    {...(fresh ? { minLength: PASSWORD_MIN, autoComplete: 'new-password', help: t('At least 15 characters. Three or four words work well.') } : { autoComplete: 'current-password' })}>
    <button type="button" className={styles.show} aria-pressed={shown} aria-label={t('Show password')} onClick={() => setShown(!shown)}>{shown ? t('Hide') : t('Show')}</button>
  </Field>;
}

/** Only the test shop sends this back. It stands in for the customer's inbox. */
export function TestEmail({ mail }: { mail?: TestMail }) {
  if (!mail) return null;
  const parts = mail.text.split(/(https?:\/\/\S+)/);
  return <div className={styles.testMail}><p><strong>Test shop only.</strong> No email was sent. This is what the customer would get at {mail.to}:</p><p><strong>{mail.subject}</strong></p><p>{parts.map((part, index) => index % 2 ? <a key={index} href={part}>{part}</a> : part)}</p></div>;
}
