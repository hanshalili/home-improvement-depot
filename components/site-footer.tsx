'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowIcon } from './icons';
export function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith('/admin')) return null;
  return <footer className="site-footer"><div className="footer-top"><div><span className="eyebrow">A home worth coming home to.</span><h2>Let’s make<br/>room for more.</h2></div><Link href="/quote" className="circle-link" aria-label="Start your home project"><ArrowIcon /></Link></div><div className="footer-grid"><div className="footer-brand"><span>HOME<br/>IMPROVEMENT<br/>DEPOT<span className="brand-dot">.</span></span><p>Thoughtfully chosen.<br/>Within reach.</p></div><div><h3>Explore</h3><Link href="/products">All collections</Link><Link href="/design-services">Free design services</Link><Link href="/about">Our story</Link></div><div><h3>Visit us</h3><a href="https://www.google.com/maps/search/?api=1&query=3751+S+Dogwood+Rd+El+Centro+CA+92243" target="_blank" rel="noopener noreferrer">3751 S Dogwood Rd<br/>El Centro, CA 92243 ↗</a><Link href="/contact">Plan your visit</Link></div><div><h3>Let’s talk</h3><a href="tel:+17606884868">(760) 688-4868</a><a href="mailto:hello@thehomeimprovementdepot.com">hello@thehomeimprovementdepot.com</a><Link href="/quote">Request a quote</Link></div></div><div className="footer-bottom"><p>© {new Date().getFullYear()} Home Improvement Depot</p><div><Link href="/privacy">Privacy</Link><Link href="/admin">Owner workspace</Link><span>El Centro · Imperial Valley</span></div></div></footer>;
}
