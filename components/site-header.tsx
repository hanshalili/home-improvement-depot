'use client';
import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { MenuItem } from '@/lib/menu';
import { AccountIcon, ArrowIcon, CartIcon, CloseIcon, SearchIcon } from './icons';
import { ProductNav } from './product-nav';
import { useQuote } from './quote-provider';
import { openCart, useCartCount } from './use-cart';

// These pages open with a full photo, so the header starts clear and fills in over the first part of the scroll.
const PHOTO_PAGES = ['/', '/about', '/design-services'];
const SOLID_AFTER = 240;

function SearchForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  return <form role="search" className="header-search" action="/products" onSubmit={(event) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get('q') || '').trim();
    router.push(query ? `/products?q=${encodeURIComponent(query)}` : '/products');
    onDone();
  }}><label className="sr-only" htmlFor="header-search">Search all products</label><input id="header-search" type="search" name="q" maxLength={200} placeholder="What are you looking for?"/><button type="submit" className="icon-button" aria-label="Search"><SearchIcon/></button></form>;
}

/** `shop` is null while the test shop is off; then the saved list takes the cart's place. */
export function SiteHeader({ menu, shop }: { menu: MenuItem[]; shop: { signedIn: boolean } | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [solid, setSolid] = useState(0);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cartCount = useCartCount();
  const listCount = useQuote().ids.length;
  const overPhoto = PHOTO_PAGES.includes(pathname) && !open;
  useEffect(() => {
    const read = () => setSolid(Math.round(Math.min(Math.max(window.scrollY / SOLID_AFTER, 0), 1) * 50) / 50);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [pathname]);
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
  const close = () => setOpen(false);
  const count = shop ? cartCount : listCount;
  const basketLabel = shop ? 'My cart' : 'My list';
  const basketName = `${basketLabel}, ${count} ${count === 1 ? 'item' : 'items'}`;
  const basket = <><CartIcon/><span className="header-label">{basketLabel}</span>{count > 0 && <span className="header-count">{count}</span>}</>;
  const account = shop?.signedIn ? 'My account' : 'Sign in';
  const fill = overPhoto ? solid : 1;
  return <header ref={header} className={`site-header ${fill < .4 ? 'is-clear' : ''}`} style={{ '--solid': fill } as CSSProperties}>
    <div className="header-top">
      <Link href="/" className="brand" aria-label="Home Improvement Depot home" onClick={close}><SiteImage src="/media/logo-on-light.png" alt="Home Improvement Depot" width={513} height={281} sizes="100px" priority/>{PHOTO_PAGES.includes(pathname) && <SiteImage className="brand-light" src="/media/logo-on-dark.png" alt="" width={513} height={281} sizes="100px" priority/>}</Link>
      <SearchForm onDone={close}/>
      <Link href="/quote?type=appointment" className="button button-primary header-cta">Free design &amp; quote</Link>
      <div className="header-links">
        {shop && <Link href="/account" onClick={close}><AccountIcon/><span className="header-label">{account}</span></Link>}
        {/* The cart page already shows the whole cart, so there the button is an ordinary link. */}
        {shop && pathname !== '/cart' ? <button type="button" aria-label={basketName} aria-haspopup="dialog" onClick={() => { close(); openCart(); }}>{basket}</button> : <Link href={shop ? '/cart' : '/quote'} aria-label={basketName} onClick={close}>{basket}</Link>}
      </div>
      <button ref={trigger} type="button" className="menu-toggle icon-button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <CloseIcon/> : <span className="menu-lines"><span/><span/><span/></span>}</button>
    </div>
    <ProductNav items={menu}/>
    <nav className="mobile-navigation" id="mobile-navigation" aria-label="Mobile navigation" hidden={!open}>
      {menu.flatMap((item) => item.href.startsWith('/collections/') ? [item] : item.groups.flatMap((group) => group.links)).map(({ label, href }) => <Link key={href} href={href} onClick={close}>{label}<ArrowIcon/></Link>)}
      <Link href="/quote?type=appointment" className="button button-primary" onClick={close}>Free design &amp; quote<ArrowIcon/></Link>
      <p>3751 S Dogwood Rd, El Centro, California</p>
    </nav>
  </header>;
}
