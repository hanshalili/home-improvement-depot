'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Field, formValues, PasswordField, TestEmail, useAccountSend } from './account-fields';
import { SubmitButton } from './account-forms';
import styles from './account.module.css';
import { useT } from './language';
import { reloadCart } from './use-cart';
import { forgetForm } from './use-kept-form';

function Section({ title, button, done, change, children }: { title: string; button: string; done: string; change: 'details' | 'email' | 'password'; children: (problems: Record<string, string[]>) => React.ReactNode }) {
  const router = useRouter();
  const { send, pending, answer, problems, error } = useAccountSend();
  // A saved password must not stay in the boxes, so the form starts over after each success.
  const [round, setRound] = useState(0);
  async function submit(event: FormEvent<HTMLFormElement>) {
    if (!(await send('PATCH', '', { change, ...formValues(event) }))?.ok) return;
    if (change !== 'details') setRound(round + 1);
    router.refresh();
  }
  return <details className={styles.setting}><summary>{title}</summary><form key={round} onSubmit={submit} aria-label={title}>
    {children(problems)}
    {error && !Object.keys(problems).length && <div className="form-error" role="alert">{error}</div>}
    <SubmitButton pending={pending}>{button}</SubmitButton>
    <p role="status">{answer?.ok && done}</p>
    <TestEmail mail={answer?.ok ? answer.testEmail : undefined}/>
  </form></details>;
}

export function AccountSettings({ name, email, phone }: { name: string; email: string; phone: string }) {
  const t = useT(), router = useRouter();
  const { send, pending, problems, error } = useAccountSend();
  return <div className={styles.settings}><h2>{t('Your details')}</h2>
    <Section title={t('Name and phone')} button={t('Save')} done={t('Saved.')} change="details">{(problems) => <>
      <Field name="name" label={t('Your name')} autoComplete="name" required minLength={2} maxLength={120} defaultValue={name} problems={problems}/>
      <Field name="phone" type="tel" label={t('Phone number')} optional autoComplete="tel" maxLength={40} defaultValue={phone} problems={problems}/>
    </>}</Section>
    <Section title={t('Change email')} button={t('Send me a link')} done={t('We sent a link to your new address. Your email changes when you open it.')} change="email">{(problems) => <>
      <p>{t('Your email is {email}.', { email })}</p>
      <Field name="email" type="email" label={t('New email address')} autoComplete="email" required maxLength={254} problems={problems}/>
      <PasswordField name="currentPassword" label={t('Current password')} problems={problems}/>
    </>}</Section>
    <Section title={t('Change password')} button={t('Save new password')} done={t('Your new password is saved. Other devices were signed out.')} change="password">{(problems) => <>
      <PasswordField name="currentPassword" label={t('Current password')} problems={problems}/>
      <PasswordField fresh label={t('New password')} problems={problems}/>
    </>}</Section>
    <details className={styles.setting}><summary>{t('Delete account')}</summary><form aria-label={t('Delete account')} onSubmit={async (event) => {
      if ((await send('DELETE', '', formValues(event)))?.ok) { forgetForm(); reloadCart(); router.refresh(); }
    }}>
      <p>{t('This removes your account, your discount and your trade request for good. Requests you already sent stay with the store.')}</p>
      <PasswordField name="currentPassword" label={t('Current password')} problems={problems}/>
      {error && !Object.keys(problems).length && <div className="form-error" role="alert">{error}</div>}
      <SubmitButton pending={pending}>{t('Delete my account')}</SubmitButton>
    </form></details>
  </div>;
}
