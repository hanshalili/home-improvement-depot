'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { AccountForms } from './account-forms';
import styles from './account.module.css';
import { AccountIcon, CloseIcon } from './icons';
import { useLocale, useT } from './language';

/** `soon` is the public site before accounts open: the button is there and says so honestly, with no form to fill in. */
export interface AccountState { signedIn: boolean; botKey: string | null; soon?: boolean }

export function AccountsSoon({ focus = false, onLeave }: { focus?: boolean; onLeave?: () => void }) {
  const t = useT(), heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) heading.current?.focus(); }, [focus]);
  return <div className={styles.sent}>
    <h2 ref={heading} tabIndex={-1}>{t('Accounts are coming soon')}</h2>
    <p>{t('Signing in is not open yet. You do not need an account: add products to your cart and send a quote request, and our team will get back to you.')}</p>
    <Link href="/products" className={`button button-primary ${styles.soonButton}`} onClick={onLeave}>{t('Shop all products')}</Link>
  </div>;
}

/** The panel has room beside the header on a computer. A phone opens the account page instead. */
const ROOMY = '(min-width: 1001px)';

export function AccountMenu({ signedIn, botKey, soon = false, open, setOpen, onLeave }: AccountState & { open: boolean; setOpen: (open: boolean) => void; onLeave: () => void }) {
  const t = useT(), locale = useLocale(), pathname = usePathname();
  const box = useRef<HTMLDivElement>(null), link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); link.current?.focus(); } };
    const narrow = window.matchMedia(ROOMY), shrink = () => { if (!narrow.matches) setOpen(false); };
    document.addEventListener('pointerdown', outside); document.addEventListener('focusin', outside); document.addEventListener('keydown', key); narrow.addEventListener('change', shrink);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', key); narrow.removeEventListener('change', shrink); };
  }, [open, setOpen]);
  const panel = !signedIn && !pathname.startsWith('/account');
  return <div ref={box} className={styles.menu} data-words={!signedIn && locale === 'en'}>
    <Link ref={link} href="/account" prefetch={false} aria-expanded={panel ? open : undefined} aria-controls={panel && open ? 'account-panel' : undefined} onClick={(event) => {
      if (panel && window.matchMedia(ROOMY).matches && !event.metaKey && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); setOpen(!open); } else onLeave();
    }}><AccountIcon/><span className="header-label">{signedIn ? t('My account') : t('Sign in')}</span></Link>
    {panel && open && <div id="account-panel" className={styles.panel} role="dialog" aria-label={t('Your account')}>
      <button type="button" className={`icon-button ${styles.close}`} aria-label={t('Close')} onClick={() => { setOpen(false); link.current?.focus(); }}><CloseIcon/></button>
      {soon ? <AccountsSoon focus onLeave={() => { setOpen(false); onLeave(); }}/> : <AccountForms botKey={botKey} focus onDone={() => setOpen(false)}/>}
    </div>}
  </div>;
}
