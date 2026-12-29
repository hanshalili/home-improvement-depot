'use client';
import { useEffect, useImperativeHandle, useRef } from 'react';
import type { Ref } from 'react';
import { useLocale } from './language';

interface Turnstile {
  render(box: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }
export interface BotCheckHandle { token(): Promise<string>; reset(): void }
const WAIT_MS = 20_000;

let loading: Promise<Turnstile> | undefined;
/** The check is loaded only when a form that needs it is opened, so other pages stay fast and private. */
function load(): Promise<Turnstile> {
  return loading ||= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error());
    script.onerror = () => { script.remove(); loading = undefined; reject(new Error()); };
    document.head.append(script);
  });
}

/** Cloudflare Turnstile. Most people see nothing; it asks for one click only when a visit looks automated. */
export function BotCheck({ siteKey, action, ref }: { siteKey: string | null; action: 'signup' | 'reset'; ref: Ref<BotCheckHandle> }) {
  const box = useRef<HTMLDivElement>(null);
  const state = useRef<{ token: string; id?: string; waiting: ((token: string) => void)[] }>({ token: '', waiting: [] });
  const language = useLocale();
  useImperativeHandle(ref, () => ({
    token: () => new Promise((resolve) => {
      const { token, waiting } = state.current;
      if (!siteKey || token) { resolve(token); return; }
      // The server explains what to do when the check did not finish.
      waiting.push(resolve); setTimeout(() => resolve(''), WAIT_MS);
    }),
    reset: () => { state.current.token = ''; if (state.current.id) window.turnstile?.reset(state.current.id); },
  }), [siteKey]);
  useEffect(() => {
    if (!siteKey) return;
    let gone = false;
    const now = state.current;
    const settle = (token: string) => { now.token = token; now.waiting.splice(0).forEach((resolve) => resolve(token)); };
    load().then((turnstile) => {
      if (gone || !box.current) return;
      now.id = turnstile.render(box.current, { sitekey: siteKey, action, language, theme: 'light', size: 'flexible', appearance: 'interaction-only', 'response-field': false, callback: settle, 'expired-callback': () => { now.token = ''; } });
    }).catch(() => settle(''));
    return () => { gone = true; if (now.id) window.turnstile?.remove(now.id); now.id = undefined; now.token = ''; };
  }, [siteKey, action, language]);
  return <div ref={box}/>;
}
