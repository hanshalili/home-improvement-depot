'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Field, formValues, PasswordField, TestEmail, useAccountSend } from './account-fields';
import type { TestMail } from './account-fields';
import styles from './account.module.css';
import { BotCheck } from './bot-check';
import type { BotCheckHandle } from './bot-check';
import { ArrowIcon } from './icons';
import { useT } from './language';
import { reloadCart } from './use-cart';

export type AccountView = 'signin' | 'register' | 'forgot';
type Sent = { why: 'register' | 'unconfirmed' | 'forgot'; email: string; mail?: TestMail };

export function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  const t = useT();
  return <button className="button button-primary" disabled={pending}>{pending ? t('One moment…') : children}<ArrowIcon/></button>;
}

/** Sign in, create an account, or ask for a new password. Used in the header's panel and on the account page. */
export function AccountForms({ botKey, start = 'signin', focus = false, onDone }: { botKey: string | null; start?: AccountView; focus?: boolean; onDone?: () => void }) {
  const t = useT(), router = useRouter();
  const [view, setView] = useState<AccountView>(start);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const root = useRef<HTMLDivElement>(null), check = useRef<BotCheckHandle>(null), moved = useRef(focus);
  const { send, pending, problems, error } = useAccountSend();
  // After a change of form the keyboard and screen readers continue in the new one.
  useEffect(() => {
    if (moved.current) root.current?.querySelector<HTMLElement>(sent ? 'h2' : 'form input')?.focus();
    moved.current = true;
  }, [view, sent]);
  const show = (next: AccountView) => { setSent(null); setView(next); };

  async function submit(values: Record<string, string>) {
    setEmail(values.email);
    if (view === 'signin') {
      const answer = await send('POST', '/login', values);
      if (!answer?.ok) return;
      if (answer.unconfirmed) { setSent({ why: 'unconfirmed', email: values.email, mail: answer.testEmail }); return; }
      reloadCart(); router.refresh(); onDone?.();
      return;
    }
    const answer = await send('POST', view === 'register' ? '/signup' : '/password-reset', { ...values, check: await check.current!.token() });
    // Each pass of the bot check works once.
    check.current?.reset();
    if (answer?.ok) setSent({ why: view, email: values.email, mail: answer.testEmail });
  }

  if (sent) return <div ref={root} className={styles.sent}>
    <h2 tabIndex={-1}>{t('Check your email')}</h2>
    <p>{sent.why === 'forgot' ? t('If {email} has an account, a link to choose a new password is on its way. It works for 30 minutes.', { email: sent.email })
      : sent.why === 'unconfirmed' ? t('Your email is not confirmed yet. We sent a new link to {email}. Open it within 24 hours to finish.', { email: sent.email })
      : t('We sent a link to {email}. Open it within 24 hours to finish your account.', { email: sent.email })}</p>
    <p>{t('Nothing there? Look in the spam folder too.')}</p>
    <TestEmail mail={sent.mail}/>
    <button type="button" className="text-link" onClick={() => show(sent.why === 'register' ? 'register' : 'signin')}>{t('Go back')}</button>
  </div>;

  return <div ref={root} className={styles.forms}>
    {view === 'forgot' ? <h2>{t('Forgot your password?')}</h2> : <div className={styles.tabs} role="group" aria-label={t('Your account')}>
      <button type="button" aria-pressed={view === 'signin'} onClick={() => show('signin')}>{t('Sign in')}</button>
      <button type="button" aria-pressed={view === 'register'} onClick={() => show('register')}>{t('Register')}</button>
    </div>}
    <form key={view} aria-label={view === 'signin' ? t('Sign in') : view === 'register' ? t('Create an account') : t('Forgot your password?')} onSubmit={(event) => void submit(formValues(event))}>
      {view === 'forgot' && <p>{t('Enter your email and we will send you a link to choose a new password.')}</p>}
      {view === 'register' && <Field name="name" label={t('Your name')} autoComplete="name" required minLength={2} maxLength={120} problems={problems}/>}
      <Field name="email" type="email" label={t('Email address')} autoComplete={view === 'signin' ? 'username' : 'email'} required maxLength={254} defaultValue={email} problems={problems}/>
      {view === 'register' && <Field name="phone" type="tel" label={t('Phone number')} optional autoComplete="tel" maxLength={40} problems={problems}/>}
      {view !== 'forgot' && <PasswordField label={t('Password')} fresh={view === 'register'} problems={problems}/>}
      {view !== 'signin' && <BotCheck ref={check} siteKey={botKey} action={view === 'register' ? 'signup' : 'reset'}/>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <SubmitButton pending={pending}>{view === 'signin' ? t('Sign in') : view === 'register' ? t('Create account') : t('Send me a link')}</SubmitButton>
      {view === 'register' && <p className={styles.note}>{t('We email you a link to confirm it is really you.')} <Link href="/privacy" onClick={onDone}>{t('Read our privacy information.')}</Link></p>}
    </form>
    {view === 'signin' && <button type="button" className={styles.quiet} onClick={() => show('forgot')}>{t('Forgot your password?')}</button>}
    {view === 'forgot' && <button type="button" className={styles.quiet} onClick={() => show('signin')}>{t('Back to sign in')}</button>}
  </div>;
}

export function SignOutButton() {
  const t = useT(), router = useRouter();
  const { send, pending, error } = useAccountSend();
  return <><button type="button" className="text-link" disabled={pending} onClick={async () => { if ((await send('POST', '/logout'))?.ok) { reloadCart(); router.refresh(); } }}>{t('Sign out')}</button>{error && <p role="alert">{error}</p>}</>;
}
