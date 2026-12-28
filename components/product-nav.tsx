'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { MenuItem } from '@/lib/menu';
import { ChevronIcon } from './icons';

function MenuEntry({ item }: { item: MenuItem }) {
  const pathname = usePathname();
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  const link = <Link href={item.href} aria-current={pathname === item.href ? 'page' : undefined} onClick={() => setOpen(false)}>{item.label}</Link>;
  if (!item.groups.length) return <li>{link}</li>;
  return <li onPointerEnter={(event) => event.pointerType === 'mouse' && setOpen(true)} onPointerLeave={(event) => event.pointerType === 'mouse' && setOpen(false)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    {link}
    <button ref={button} type="button" className="menu-button" aria-label={`${item.label} menu`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><ChevronIcon/></button>
    <div id={id} className="product-menu" hidden={!open}>{item.groups.map((group) => <div key={group.label}><p>{group.label}</p>{group.links.map(({ label, href }) => <Link key={href} href={href} onClick={() => setOpen(false)}>{label}</Link>)}</div>)}</div>
  </li>;
}

export function ProductNav({ items }: { items: MenuItem[] }) {
  return <nav className="product-nav" aria-label="Main navigation"><ul>{items.map((item) => <MenuEntry key={item.label} item={item}/>)}</ul></nav>;
}
