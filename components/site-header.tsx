'use client';
import type { ShownFacts } from '@/lib/store-settings';
import { SocialLinks } from './social-links';
import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { preload } from 'react-dom';
import { MORE_LINKS, ORDER_LINKS } from '@/lib/menu';
import type { MenuLink } from '@/lib/menu';
import { AccountMenu } from './account-menu';
import type { AccountState } from './account-menu';
import { ArrowIcon, CartIcon, CloseIcon } from './icons';
import { LanguageSwitch, useLocale, useT } from './language';
import { HeaderSearch } from './header-search';
import { ProductNav } from './product-nav';
import { useQuote } from './quote-provider';
import { IconSwap } from './icon-swap';
import { openCart, useCartCount, useCartLanded } from './use-cart';

// The home page opens with a full photo, so the header starts clear there and fills in over the first part of the scroll.
const SOLID_AFTER = 110;
const AWAY_AFTER = 240;

/** `shop` is null while the shop is off; then the saved list takes the cart's place. */
export function SiteHeader({ menu, shop, facts }: { menu: MenuLink[]; shop: { account: AccountState | null } | null; facts: ShownFacts }) {
  const pathname = usePathname();
  const t = useT(), locale = useLocale();
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cartCount = useCartCount(), landed = useCartLanded();
  const listCount = useQuote().ids.length;
  const [searching, setSearching] = useState(false);
  const [signing, setSigning] = useState(false);
  const openSigning = useCallback((shown: boolean) => { setSigning(shown); if (shown) setOpen(false); }, []);
  const onSearch = useCallback((shown: boolean) => { setSearching(shown); if (shown) setOpen(false); }, []);
  const overPhoto = pathname === '/' && !open && !searching && !signing;
  // Written straight to the page, because drawing the whole header again on every step of a scroll would make a phone stutter.
  useLayoutEffect(() => {
    const node = header.current;
    if (!node) return;
    let last = window.scrollY;
    const read = () => {
      const bottom = document.documentElement.scrollHeight - window.innerHeight, at = Math.min(Math.max(window.scrollY, 0), bottom);
      const fill = overPhoto ? Math.min(at / SOLID_AFTER, 1) : 1;
      node.style.setProperty('--solid', String(fill));
      node.classList.toggle('is-clear', fill < .15);
      // On a phone the header moves out of the way while someone reads down the page, and is back with the first move up.
      if (at < AWAY_AFTER || at < last - 6) node.dataset.away = 'false';
      else if (at > last + 6) node.dataset.away = 'true';
      if (Math.abs(at - last) > 6) last = at;
    };
    read();
    node.dataset.away = 'false';
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [pathname, overPhoto]);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    header.current?.querySelector<HTMLElement>('.mobile-navigation a')?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
      if (event.key !== 'Tab') return;
      // Keep the keyboard inside the header while its menu covers the page.
      const targets = Array.from(header.current?.querySelectorAll<HTMLElement>('a, input, button') || []).filter((element) => element.offsetParent !== null);
      const edge = event.shiftKey ? targets[0] : targets.at(-1);
      if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? targets.at(-1) : targets[0])?.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', handleKey); };
  }, [open]);
  if (pathname.startsWith('/admin')) return null;
  // A picture used as a mask is asked for differently, so it has to be announced that way or it is fetched twice.
  preload('/media/logo-words.png', { as: 'image', fetchPriority: 'high', crossOrigin: 'anonymous' });
  const close = () => setOpen(false);
  const count = shop ? cartCount : listCount;
  const basketLabel = shop ? t('My cart') : t('My list');
  const basketName = `${basketLabel} ${count} ${count === 1 ? t('item') : t('items')}`;
  const basket = <><CartIcon/><span className="header-label">{basketLabel}</span>{' '}{count > 0 && <span key={landed} className={`header-count ${landed ? 'pulse' : ''}`}>{count}</span>}</>;
  return <header ref={header} className={`site-header ${overPhoto ? 'is-clear' : ''}`} data-busy={open || searching || signing} style={{ '--solid': overPhoto ? 0 : 1 } as CSSProperties}>
    <div className="header-top" data-account={Boolean(shop?.account)}>
      <Link href="/" className="brand" aria-label={t('Home Improvement Depot home')} onClick={close}><SiteImage src="/media/logo-mark.png" alt="Home Improvement Depot" width={215} height={281} sizes="66px" priority/><span className="brand-words"/></Link>
      {/* Each language searches its own list, so a switch starts the box again. */}
      <HeaderSearch key={locale} onDone={close} onShown={onSearch}/>
      <Link href="/quote?type=appointment" className="button button-primary header-cta">{t('Free design & quote')}</Link>
      <div className="header-links">
        <LanguageSwitch className="header-language"/>
        {shop?.account && <AccountMenu {...shop.account} open={signing} setOpen={openSigning} onLeave={close}/>}
        {/* The cart page already shows the whole cart, so there the button is an ordinary link. */}
        {shop && pathname !== '/cart' ? <button type="button" aria-label={basketName} aria-haspopup="dialog" onClick={() => { close(); openCart(); }}>{basket}</button> : <Link href={shop ? '/cart' : '/quote'} aria-label={basketName} onClick={close}>{basket}</Link>}
      </div>
      <button ref={trigger} type="button" className="menu-toggle icon-button" aria-label={open ? t('Close navigation menu') : t('Open navigation menu')} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}><IconSwap on={open} from={<span className="menu-lines"><span/><span/><span/></span>} to={<CloseIcon/>}/></button>
    </div>
    <ProductNav links={menu.map(({ label, href }) => ({ href, label: t(label) }))}/>
    <div className="search-shade" data-shown={searching}/>
    <nav className="mobile-navigation" id="mobile-navigation" aria-label={t('Mobile navigation')} hidden={!open}>
      <LanguageSwitch className="language-switch"/>
      {[...menu, ...(shop ? ORDER_LINKS : []), ...MORE_LINKS].map(({ label, href }) => <Link key={href} href={href} onClick={close}>{t(label)}<ArrowIcon/></Link>)}
      <Link href="/quote?type=appointment" className="button button-primary" onClick={close}>{t('Free design & quote')}<ArrowIcon/></Link>
      <SocialLinks facts={facts} reviewLabel={t('Leave us a Google review')}/>
      <p>{t('3751 S Dogwood Rd, El Centro, California')}</p>
    </nav>
  </header>;
}
