'use client';
import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AccountIcon, ArrowIcon, CartIcon, CloseIcon, SearchIcon } from './icons';
import { useQuote } from './quote-provider';
import { useCartCount } from './use-cart';
const pages = [{ href: '/products', label: 'Collections' }, { href: '/design-services', label: 'Design services' }, { href: '/about', label: 'Our story' }];
function SearchForm({ id, onDone }: { id: string; onDone: () => void }) {
  const router = useRouter();
  return <form role="search" className="header-search" action="/products" onSubmit={(event) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get('q') || '').trim();
    router.push(query ? `/products?q=${encodeURIComponent(query)}` : '/products');
    onDone();
  }}><SearchIcon/><label className="sr-only" htmlFor={id}>Search all products</label><input id={id} type="search" name="q" maxLength={200} placeholder="Find a finish, style, or product…"/><button type="submit" className="icon-button" aria-label="Search"><ArrowIcon/></button></form>;
}
export function SiteHeader({ shop = false }: { shop?: boolean }) {
  const navigation = shop ? [{ href: '/shop', label: 'Shop' }, ...pages] : pages;
  const cartCount = useCartCount();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const mobileNav = useRef<HTMLElement>(null);
  const { ids } = useQuote();
  const cinematic = pathname === '/' || pathname === '/about' || pathname === '/design-services';
  useEffect(() => { const check = () => setScrolled(window.scrollY > 24); check(); window.addEventListener('scroll', check, { passive: true }); return () => window.removeEventListener('scroll', check); }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow; document.body.style.overflow = 'hidden';
    mobileNav.current?.querySelector<HTMLElement>('a')?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
      if (event.key === 'Tab') {
        const targets = [trigger.current, ...Array.from(mobileNav.current?.querySelectorAll<HTMLElement>('a, input, button') || [])].filter((element): element is HTMLElement => Boolean(element));
        const first = targets[0]; const last = targets.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', handleKey); };
  }, [open]);
  useEffect(() => {
    if (!searching) return;
    document.getElementById('header-search')?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setSearching(false); searchTrigger.current?.focus(); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [searching]);
  if (pathname.startsWith('/admin')) return null;
  const onNavigate = () => { setOpen(false); setSearching(false); };
  return <header className={`site-header ${cinematic && !scrolled && !open && !searching ? 'is-transparent' : ''} ${open ? 'is-open' : ''}`}>
    <Link href="/" className="brand" aria-label="Home Improvement Depot home" onClick={onNavigate}>
      <span className="brand-image"><SiteImage src="/media/logo.png" alt="Home Improvement Depot" width={561} height={363} sizes="160px" priority /></span>
    </Link>
    <nav className="desktop-nav" aria-label="Main navigation">{navigation.map((item) => <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? 'page' : undefined}>{item.label}</Link>)}</nav>
    <div className="header-actions"><button ref={searchTrigger} type="button" className="header-search-toggle icon-button" aria-label={searching ? 'Close search' : 'Search products'} aria-expanded={searching} aria-controls="header-search-panel" onClick={() => setSearching(!searching)}>{searching ? <CloseIcon/> : <SearchIcon/>}</button><Link href="/quote" className="quote-link" aria-label={`Your quote selection, ${ids.length} products`}>Your selection</Link>{shop && <><Link href="/account" className="header-account icon-button" aria-label="Your account"><AccountIcon/></Link><Link href="/cart" className="header-cart icon-button" aria-label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}><CartIcon/>{cartCount > 0 && <span aria-hidden="true">{cartCount}</span>}</Link></>}<Link href="/contact" className="header-contact">Visit the showroom <ArrowIcon /></Link><button ref={trigger} className="menu-toggle icon-button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <CloseIcon /> : <span className="menu-lines"><span/><span/></span>}</button></div>
    <div className="header-search-panel" id="header-search-panel" hidden={!searching}><SearchForm id="header-search" onDone={onNavigate}/></div>
    <nav ref={mobileNav} className="mobile-navigation" id="mobile-navigation" aria-label="Mobile navigation" hidden={!open}><SearchForm id="mobile-search" onDone={onNavigate}/>{navigation.map((item, index) => <Link key={item.href} href={item.href} onClick={onNavigate}><span className="eyebrow">0{index + 1}</span>{item.label}<ArrowIcon /></Link>)}<Link href="/contact" onClick={onNavigate}><span className="eyebrow">0{navigation.length + 1}</span>Visit our showroom<ArrowIcon /></Link><Link href="/quote" onClick={onNavigate}><span className="eyebrow">0{navigation.length + 2}</span>Your selection ({ids.length})<ArrowIcon /></Link>{shop && <Link href="/account" onClick={onNavigate}><span className="eyebrow">0{navigation.length + 3}</span>Your account<ArrowIcon /></Link>}<p>3751 S Dogwood Rd<br/>El Centro, California</p></nav>
  </header>;
}
