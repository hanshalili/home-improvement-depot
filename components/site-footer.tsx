'use client';
import Link from 'next/link';
import { SiteImage } from './site-image';
import { usePathname } from 'next/navigation';
import { shownNumber, storeYear, textLink } from '@/lib/store-settings';
import { ExampleTag } from '@/components/example-tag';
import type { ShownFacts, StoreFacts } from '@/lib/store-settings';
import { LanguageSwitch, useT } from './language';
import { ORDER_LINKS } from '@/lib/menu';
import { SocialLinks } from './social-links';
export function SiteFooter({ shop, text, facts }: { shop: boolean; text: string | null; facts: ShownFacts }) {
  const pathname = usePathname();
  const t = useT();
  if (pathname.startsWith('/admin')) return null;
  const example = (key: keyof StoreFacts) => facts.examples.includes(key) && <ExampleTag/>;
  return <footer className="site-footer"><div className="footer-grid"><div className="footer-brand"><SiteImage src="/media/logo-on-dark.png" alt="Home Improvement Depot" width={513} height={281} sizes="150px"/><SocialLinks facts={facts} reviewLabel={t('Leave us a Google review')}/></div><div className="footer-explore"><h3>{t('Explore')}</h3><div><Link href="/products">{t('All collections')}</Link>{shop && ORDER_LINKS.map(({ label, href }) => <Link key={href} href={href}>{t(label)}</Link>)}<Link href="/design-services">{t('Free design services')}</Link><Link href="/about">{t('Our story')}</Link>{(facts.delivery || facts.returns) && <Link href="/delivery-returns">{t('Delivery and returns')} {(example('delivery') || example('returns'))}</Link>}</div></div><div><h3>{t('Visit us')}</h3><a href="https://www.google.com/maps/search/?api=1&query=3751+S+Dogwood+Rd+El+Centro+CA+92243" target="_blank" rel="noopener noreferrer">3751 S Dogwood Rd<br/>El Centro, CA 92243&nbsp;↗</a>{facts.hours && <p className="footer-hours">{facts.hours} {example('hours')}</p>}<Link href="/contact">{t('Plan your visit')}</Link></div><div><h3>{t('Let’s talk')}</h3><a href="tel:+17606884868">(760) 688-4868</a>{text && <a href={textLink(text, '')}>{t('Text us at {number}', { number: shownNumber(text) })}</a>}<a href="mailto:hello@thehomeimprovementdepot.com">hello@<wbr/>thehome<wbr/>improvementdepot.com</a><Link href="/quote">{t('Request a quote')}</Link>{facts.reviewUrl && <a href={facts.reviewUrl} target="_blank" rel="noopener noreferrer">{t('Leave us a Google review')}&nbsp;↗</a>}</div></div><div className="footer-bottom"><p>© {storeYear()} Home Improvement Depot</p><div><LanguageSwitch/><Link href="/privacy">{t('Privacy')}</Link><Link href="/admin">{t('Owner workspace')}</Link><span>{t('El Centro · Imperial Valley')}</span></div></div></footer>;
}
