'use client';
import Link from 'next/link';
import { SiteImage } from './site-image';
import { usePathname } from 'next/navigation';
import { shownNumber, textLink } from '@/lib/store-settings';
import { ORDER_LINKS } from '@/lib/menu';
export function SiteFooter({ shop, text }: { shop: boolean; text: string | null }) {
  const pathname = usePathname();
  if (pathname.startsWith('/admin')) return null;
  return <footer className="site-footer"><div className="footer-grid"><div className="footer-brand"><SiteImage src="/media/logo-on-dark.png" alt="Home Improvement Depot" width={513} height={281} sizes="150px"/></div><div><h3>Explore</h3><Link href="/products">All collections</Link>{shop && ORDER_LINKS.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}<Link href="/design-services">Free design services</Link><Link href="/about">Our story</Link></div><div><h3>Visit us</h3><a href="https://www.google.com/maps/search/?api=1&query=3751+S+Dogwood+Rd+El+Centro+CA+92243" target="_blank" rel="noopener noreferrer">3751 S Dogwood Rd<br/>El Centro, CA 92243 ↗</a><Link href="/contact">Plan your visit</Link></div><div><h3>Let’s talk</h3><a href="tel:+17606884868">(760) 688-4868</a>{text && <a href={textLink(text, '')}>Text us at {shownNumber(text)}</a>}<a href="mailto:hello@thehomeimprovementdepot.com">hello@<wbr/>thehome<wbr/>improvementdepot.com</a><Link href="/quote">Request a quote</Link></div></div><div className="footer-bottom"><p>© {new Date().getFullYear()} Home Improvement Depot</p><div><Link href="/privacy">Privacy</Link><Link href="/admin">Owner workspace</Link><span>El Centro · Imperial Valley</span></div></div></footer>;
}
