'use client';
import { useT } from '@/components/language';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { MenuLink } from '@/lib/menu';

export function ProductNav({ links }: { links: MenuLink[] }) {
  const t = useT();
  const pathname = usePathname();
  return <nav className="product-nav" aria-label={t('Main navigation')}><ul>{links.map(({ label, href }) => <li key={href}><Link href={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link></li>)}</ul></nav>;
}
