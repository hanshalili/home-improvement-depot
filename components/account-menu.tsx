'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { AccountForms } from './account-forms';
import styles from './account.module.css';
import { AccountIcon, CloseIcon } from './icons';
import { useLocale, useT } from './language';

export interface AccountState { signedIn: boolean; botKey: string | null }

/** The panel has room beside the header on a computer. A phone opens the account page instead. */
const ROOMY = '(min-width: 1001px)';

export function AccountMenu({ signedIn, botKey, open, setOpen, onLeave }: AccountState & { open: boolean; setOpen: (open: boolean) => void; onLeave: () => void }) {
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
      <AccountForms botKey={botKey} focus onDone={() => setOpen(false)}/>
    </div>}
  </div>;
}
