'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowIcon } from './icons';
import styles from './shop.module.css';

async function send(path: string, body?: Record<string, unknown>): Promise<string> {
  try {
    const response = await fetch(`/api/account/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return response.ok ? '' : (await response.json()).error || 'Please try again.';
  } catch { return 'We could not reach the website. Please try again.'; }
}

function AccountForm({ path, title, button, children }: { path: 'login' | 'signup'; title: string; button: string; children: React.ReactNode }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    const problem = await send(path, data);
    setError(problem);
    setPending(false);
    if (!problem) router.refresh();
  }
  return <form onSubmit={submit} aria-label={title}><h2>{title}</h2>{children}{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-primary" disabled={pending}>{pending ? 'One moment…' : button}<ArrowIcon/></button></form>;
}

export function AccountForms() {
  return <div className={styles.account}>
    <AccountForm path="login" title="Sign in" button="Sign in">
      <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="username" required maxLength={254}/></label>
      <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label>
    </AccountForm>
    <AccountForm path="signup" title="Create an account" button="Create account">
      <label className="field"><span>Your name</span><input name="name" autoComplete="name" required minLength={2} maxLength={120}/></label>
      <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
      <label className="field"><span>Password (at least 10 characters)</span><input name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={256}/></label>
    </AccountForm>
  </div>;
}

export function SignOutButton() {
  const router = useRouter();
  const [error, setError] = useState('');
  return <><button type="button" className="text-link" onClick={async () => { const problem = await send('logout'); setError(problem); if (!problem) router.refresh(); }}>Sign out</button>{error && <p role="alert">{error}</p>}</>;
}
