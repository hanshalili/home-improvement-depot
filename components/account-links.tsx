'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formValues, PasswordField, useAccountSend } from './account-fields';
import { SubmitButton } from './account-forms';
import styles from './account.module.css';
import { useT } from './language';
import { reloadCart } from './use-cart';

// The secret part of an emailed link comes after the # sign, so it never reaches a server log.
const token = () => window.location.hash.slice(1);

/** A button, because some mail programs open every link by themselves to check it. */
export function ConfirmAccount() {
  const t = useT(), router = useRouter();
  const { send, pending, problems, error } = useAccountSend();
  const [asking, setAsking] = useState(false);
  return <form className={styles.card} aria-label={t('Confirm your email')} onSubmit={async (event) => {
    const { password } = formValues(event);
    const result = await send('PUT', '/signup', { token: token(), ...(password ? { password } : {}) });
    if (result?.status === 403) setAsking(true);
    if (result?.ok) { reloadCart(); router.replace('/account'); router.refresh(); }
  }}>
    <p>{asking ? t('You opened the link on another device or browser. Enter the password you chose to finish.') : t('One more step and your account is ready.')}</p>
    {asking && <PasswordField label={t('Password')} problems={problems}/>}
    {error && !problems.password && <div className="form-error" role="alert">{error}</div>}
    <SubmitButton pending={pending}>{t('Confirm my email')}</SubmitButton>
    {error && <p className={styles.note}><Link href="/account">{t('Go to sign in')}</Link></p>}
  </form>;
}

export function ResetPassword() {
  const t = useT();
  const { send, pending, answer, problems, error } = useAccountSend();
  if (answer?.ok) return <div className={styles.card}><p role="status">{t('Your new password is saved, and every device was signed out.')}</p><Link href="/account" className="button button-primary">{t('Go to sign in')}</Link></div>;
  return <form className={styles.card} aria-label={t('Choose a new password')} onSubmit={(event) => void send('PUT', '/password-reset', { token: token(), password: formValues(event).password })}>
    <PasswordField fresh label={t('New password')} problems={problems}/>
    {error && !problems.password && <div className="form-error" role="alert">{error}</div>}
    <SubmitButton pending={pending}>{t('Save new password')}</SubmitButton>
    {error && !problems.password && <p className={styles.note}><Link href="/account/forgot">{t('Ask for a new link')}</Link></p>}
  </form>;
}

export function ConfirmNewEmail() {
  const t = useT();
  const { send, pending, answer, problems, error } = useAccountSend();
  const [asking, setAsking] = useState(false);
  if (answer?.ok) return <div className={styles.card}><p role="status">{t('Your new email is confirmed. Use it the next time you sign in.')}</p><Link href="/account" className="button button-primary">{t('Go to your account')}</Link></div>;
  return <form className={styles.card} aria-label={t('Confirm your new email')} onSubmit={async (event) => {
    const { password } = formValues(event);
    if ((await send('PUT', '/email', { token: token(), ...(password ? { password } : {}) }))?.status === 403) setAsking(true);
  }}>
    <p>{t('Confirm this address to use it for your account.')}</p>
    {asking && <PasswordField label={t('Password')} problems={problems}/>}
    {error && !problems.password && <div className="form-error" role="alert">{error}</div>}
    <SubmitButton pending={pending}>{t('Confirm my new email')}</SubmitButton>
  </form>;
}
