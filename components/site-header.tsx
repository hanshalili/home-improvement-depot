'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowIcon, CloseIcon } from './icons';
import { useQuote } from './quote-provider';
const navigation = [{ href: '/products', label: 'Collections' }, { href: '/design-services', label: 'Design services' }, { href: '/about', label: 'Our story' }];
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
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
        const targets = [trigger.current, ...Array.from(mobileNav.current?.querySelectorAll<HTMLElement>('a') || [])].filter((element): element is HTMLElement => Boolean(element));
        const first = targets[0]; const last = targets.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', handleKey); };
  }, [open]);
  if (pathname.startsWith('/admin')) return null;
  const onNavigate = () => setOpen(false);
  return <header className={`site-header ${cinematic && !scrolled && !open ? 'is-transparent' : ''} ${open ? 'is-open' : ''}`}>
    <Link href="/" className="brand" aria-label="Home Improvement Depot home" onClick={onNavigate}>
      <span className="brand-image"><Image src="/media/logo.png" alt="Home Improvement Depot" width={561} height={363} priority /></span>
    </Link>
    <nav className="desktop-nav" aria-label="Main navigation">{navigation.map((item) => <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? 'page' : undefined}>{item.label}</Link>)}</nav>
    <div className="header-actions"><Link href="/quote" className="quote-link" aria-label={`Your quote selection, ${ids.length} products`}>Your selection</Link><Link href="/contact" className="header-contact">Visit the showroom <ArrowIcon /></Link><button ref={trigger} className="menu-toggle icon-button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <CloseIcon /> : <span className="menu-lines"><span/><span/></span>}</button></div>
    <nav ref={mobileNav} className="mobile-navigation" id="mobile-navigation" aria-label="Mobile navigation" hidden={!open}>{navigation.map((item, index) => <Link key={item.href} href={item.href} onClick={onNavigate}><span className="eyebrow">0{index + 1}</span>{item.label}<ArrowIcon /></Link>)}<Link href="/contact" onClick={onNavigate}><span className="eyebrow">04</span>Visit our showroom<ArrowIcon /></Link><Link href="/quote" onClick={onNavigate}><span className="eyebrow">05</span>Your selection ({ids.length})<ArrowIcon /></Link><p>3751 S Dogwood Rd<br/>El Centro, California</p></nav>
  </header>;
}
