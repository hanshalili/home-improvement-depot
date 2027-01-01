'use client';
import { useLocale, useT } from '@/components/language';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { markTyped, PAGE_IMAGE, searchHref, searchList, suggest } from '@/lib/search';
import type { SearchIndex } from '@/lib/search';
import { CloseIcon, SearchIcon } from './icons';
import { SiteImage } from './site-image';

const SHOWN = 10;

/** Finishes the words while someone types, each with a small photo. Enter opens the page with all of them. */
export function HeaderSearch({ onDone, onShown }: { onDone: () => void; onShown: (shown: boolean) => void }) {
  const t = useT(), locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const asked = useRef(false);
  const load = useCallback(() => {
    if (asked.current) return;
    asked.current = true;
    // Without the list, Enter still opens the results page.
    fetch(searchList(locale)).then((response) => response.ok ? response.json() : Promise.reject(new Error())).then(setIndex, () => { asked.current = false; });
  }, [locale]);
  // The results page keeps its words in the box, and words typed while the page was loading count too.
  useEffect(() => {
    const box = input.current!;
    if (document.activeElement === box) { load(); setQuery(box.value); setOpen(true); }
    else { box.value = pathname === '/search' ? new URLSearchParams(window.location.search).get('q') ?? '' : ''; setQuery(box.value); }
  }, [pathname, load]);
  // Photos of a floor, a countertop or a room fill their square.
  const full = useMemo(() => new Set([PAGE_IMAGE, ...index?.items.flatMap(({ fills, image }) => fills ? [image] : []) ?? []]), [index]);
  const text = query.trim();
  const found = open && text && index ? suggest(index, text, SHOWN) : null;
  const shown = Boolean(found);
  useEffect(() => { onShown(shown); }, [shown, onShown]);
  // An iPhone keeps the box focused when the page is tapped, so a tap outside closes the list here.
  useEffect(() => {
    if (!shown) return;
    const close = (event: PointerEvent) => { if (!form.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    const view = window.visualViewport;
    const links = [...document.querySelectorAll<HTMLElement>('.product-nav li')];
    const fit = () => {
      // Stays above a phone's keyboard, and hides menu words that the window would cut through.
      form.current?.style.setProperty('--seen', `${view?.height ?? window.innerHeight}px`);
      const box = form.current!.getBoundingClientRect();
      for (const link of links) { const { left, right } = link.getBoundingClientRect(); link.dataset.cut = String(right > box.left - 8 && left < box.right + 8); }
    };
    fit();
    view?.addEventListener('resize', fit);
    return () => {
      document.removeEventListener('pointerdown', close);
      view?.removeEventListener('resize', fit);
      for (const link of links) delete link.dataset.cut;
    };
  }, [shown]);
  const finish = () => { setOpen(false); input.current?.blur(); onDone(); };
  return <form ref={form} role="search" data-open={shown} className="header-search" action="/search" onSubmit={(event) => {
    event.preventDefault();
    const words = input.current!.value.trim();
    if (!words) { input.current!.focus(); return; }
    router.push(searchHref(words));
    finish();
  }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={(event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const stops = [input.current!, ...form.current!.querySelectorAll('a')];
      const next = stops[stops.indexOf(document.activeElement as HTMLInputElement) + (event.key === 'ArrowDown' ? 1 : -1)];
      if (found && next) { event.preventDefault(); next.focus(); }
    }
    if (event.key !== 'Escape' || !open) return;
    // Browsers empty a search box on Escape. The first press only closes the list.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    input.current?.focus();
  }}>
    <label className="sr-only" htmlFor="header-search">{t('Search all products')}</label>
    <input ref={input} id="header-search" type="search" name="q" maxLength={200} autoComplete="off" enterKeyHint="search" placeholder={t('What are you looking for?')} onFocus={() => { load(); setOpen(true); }} onChange={(event) => { load(); setQuery(event.target.value); setOpen(true); }}/>
    {query && <button type="button" className="icon-button search-clear" aria-label={t('Clear search')} onClick={() => { input.current!.value = ''; setQuery(''); input.current!.focus(); }}><CloseIcon/></button>}
    <button type="submit" className="icon-button" aria-label={t('Search')}><SearchIcon/></button>
    <span className="sr-only" role="status">{found && `${found.length} ${found.length === 1 ? t('suggestion') : t('suggestions')}`}</span>
    {/* Keeps the box focused on a press, so the list is still there when the press lands. */}
    {found && <div className="search-panel" onPointerDown={(event) => event.pointerType === 'mouse' && event.preventDefault()}>{found.length ?
      <ul aria-label={t('Suggestions')}>{found.map(({ label, image, href }) => <li key={href}><Link href={href} onClick={finish}><span className="search-photo" data-fill={full.has(image)}><SiteImage src={image} alt="" width={46} height={46} sizes="46px"/></span><span>{markTyped(label, text).map(({ text: part, added }, index) => added ? <b key={index}>{part}</b> : part)}</span></Link></li>)}</ul>
      : <p>{t('Nothing found. Try another word.')}</p>}</div>}
  </form>;
}
