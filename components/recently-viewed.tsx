'use client';
import { useLocale, useT } from '@/components/language';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { searchList } from '@/lib/search';
import type { SearchIndex, SearchItem } from '@/lib/search';
import { cleanViewed, withViewed } from '@/lib/viewed';
import styles from './catalog.module.css';
import { SiteImage } from './site-image';

const KEY = 'hidepot-viewed-v1', SHOWN = 6;
function read(): string[] { try { return cleanViewed(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; } }

/** The products this browser looked at before, so nobody has to remember a name. On a product's own page, `slug` is added to the list. */
export function RecentlyViewed({ slug }: { slug?: string }) {
  const t = useT(), locale = useLocale();
  const place = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<SearchItem[]>([]);
  useEffect(() => {
    const before = read();
    if (slug) try { localStorage.setItem(KEY, JSON.stringify(withViewed(before, slug))); } catch { /* Private browsing: the list just is not kept. */ }
    const wanted = before.filter((one) => one !== slug);
    if (!wanted.length) return;
    // Names and photos come from the shop's own list, so a product the store has hidden is left out. It is only fetched when someone scrolls near or past it.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      fetch(searchList(locale)).then((response) => response.ok ? response.json() as Promise<SearchIndex> : Promise.reject(new Error()))
        .then((index) => setItems(wanted.flatMap((one) => index.items.find((item) => item.slug === one) ?? []).slice(0, SHOWN)), () => { /* The page is complete without it. */ });
    }, { rootMargin: '9999px 0px 400px' });
    observer.observe(place.current!);
    return () => observer.disconnect();
  }, [slug, locale]);
  return <div ref={place}>{items.length > 0 && <section className={styles.viewed} aria-labelledby="viewed-title"><h2 id="viewed-title">{t('Recently viewed')}</h2>
    <ul>{items.map(({ slug: one, name, image, fills }) => <li key={one}><Link href={`/products/${one}`}><span className={styles.photo} data-fill={fills}><SiteImage src={image} alt="" fill sizes="(max-width: 800px) 40vw, 16vw"/></span>{name}</Link></li>)}</ul>
  </section>}</div>;
}
