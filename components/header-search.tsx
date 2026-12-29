'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { findProducts } from '@/lib/search';
import type { SearchItem } from '@/lib/search';
import { CloseIcon, SearchIcon } from './icons';
import { SiteImage } from './site-image';

const SHOWN = 10;
const pageFor = (query: string) => `/search?q=${encodeURIComponent(query)}`;

/** Shows matching products while someone types. Enter opens the page with all of them. */
export function HeaderSearch({ onDone, onShown }: { onDone: () => void; onShown: (shown: boolean) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<SearchItem[] | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const asked = useRef(false);
  function load() {
    if (asked.current) return;
    asked.current = true;
    // Without the list, Enter still opens the results page.
    fetch('/api/search').then((response) => response.ok ? response.json() : Promise.reject(new Error())).then(setItems, () => { asked.current = false; });
  }
  // The results page keeps its words in the box, and words typed while the page was loading count too.
  useEffect(() => {
    const box = input.current!;
    if (document.activeElement === box) { load(); setQuery(box.value); setOpen(true); }
    else { box.value = pathname === '/search' ? new URLSearchParams(window.location.search).get('q') ?? '' : ''; setQuery(box.value); }
  }, [pathname]);
  const text = query.trim();
  const found = open && text && items ? findProducts(items, text) : null;
  const shown = Boolean(found);
  useEffect(() => { onShown(shown); }, [shown, onShown]);
  // An iPhone keeps the box focused when the page is tapped, so a tap outside closes the list here.
  useEffect(() => {
    if (!shown) return;
    const close = (event: PointerEvent) => { if (!form.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [shown]);
  const finish = () => { setOpen(false); input.current?.blur(); onDone(); };
  return <form ref={form} role="search" className="header-search" action="/search" onSubmit={(event) => {
    event.preventDefault();
    const words = input.current!.value.trim();
    if (!words) { input.current!.focus(); return; }
    router.push(pageFor(words));
    finish();
  }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={(event) => {
    if (event.key !== 'Escape' || !open) return;
    // Browsers empty a search box on Escape. The first press only closes the list.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    input.current?.focus();
  }}>
    <label className="sr-only" htmlFor="header-search">Search all products</label>
    <input ref={input} id="header-search" type="search" name="q" maxLength={200} autoComplete="off" enterKeyHint="search" placeholder="What are you looking for?" onFocus={() => { load(); setOpen(true); }} onChange={(event) => { load(); setQuery(event.target.value); setOpen(true); }}/>
    {query && <button type="button" className="icon-button search-clear" aria-label="Clear search" onClick={() => { input.current!.value = ''; setQuery(''); input.current!.focus(); }}><CloseIcon/></button>}
    <button type="submit" className="icon-button" aria-label="Search"><SearchIcon/></button>
    <span className="sr-only" role="status">{found && `${found.length} ${found.length === 1 ? 'product' : 'products'} found`}</span>
    {/* Keeps the box focused on a press, so the list is still there when the press lands. */}
    {found && <div className="search-panel" onPointerDown={(event) => event.pointerType === 'mouse' && event.preventDefault()}>{found.length ? <>
      <ul aria-label="Matching products">{found.slice(0, SHOWN).map(({ slug, name, note, image }) => <li key={slug}><Link href={`/products/${slug}`} onClick={finish}><span className="search-photo"><SiteImage src={image} alt="" width={240} height={150} sizes="(max-width: 1000px) 56px, 240px"/></span><span>{name}<small>{note}</small></span></Link></li>)}</ul>
      <Link href={pageFor(text)} className="search-all" onClick={finish}>{found.length === 1 ? 'See the result' : `See all ${found.length} results`}</Link>
    </> : <p>Nothing found. Try another word.</p>}</div>}
  </form>;
}
