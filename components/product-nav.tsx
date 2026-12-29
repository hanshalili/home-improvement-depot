'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { MenuLink } from '@/lib/menu';

export function ProductNav({ links }: { links: MenuLink[] }) {
  const pathname = usePathname();
  return <nav className="product-nav" aria-label="Main navigation"><ul>{links.map(({ label, href }) => <li key={href}><Link href={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link></li>)}</ul></nav>;
}
