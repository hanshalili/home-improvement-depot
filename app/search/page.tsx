import { colorKey, requestedId } from '@/lib/requested-size';
import { currentLocale, serverT } from '@/lib/server/language';
import { askedColors, codesInSpanish, pagesInSpanish, SPANISH } from '@/lib/server/search-es';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ViewTransition } from 'react';
import { SiteImage } from '@/components/site-image';
import styles from '@/components/catalog.module.css';
import { getCatalog } from '@/lib/catalog';
import { optionName, productName } from '@/lib/names';
import { findByCode } from '@/lib/order-list';
import { fillsFrame } from '@/lib/photos';
import { visitorItems } from '@/lib/server/customer-session';
import { findNamed, findPages, findProducts, meantQuery, searchCodes, sitePages, toSearchItem, searchWords } from '@/lib/search';
import { shopEnabled } from '@/lib/server/shop';
import { getStoreSettings } from '@/lib/server/store-settings';

type Props = { searchParams: Promise<{ q?: string | string[] }> };
const read = (q?: string | string[]) => (typeof q === 'string' ? q : '').trim().slice(0, 200);
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> { const query = read((await searchParams).q); const t = await serverT(); return { title: query ? t('Results for {query}', { query }) : t('Search'), robots: { index: false } }; }

/** "Gold handle" opens the handle with gold already chosen. */
function hrefFor(slug: string, colors: string[], query: string, spanish: boolean): string {
  const words = searchWords(query);
  const asked = colors.length < 2 ? [] : spanish ? askedColors(colors, query) : colors.filter((color) => words.includes(colorKey(color)));
  return asked.length === 1 ? `/products/${slug}?size=${encodeURIComponent(requestedId(slug, {}, colorKey(asked[0])))}` : `/products/${slug}`;
}

export default async function SearchPage({ searchParams }: Props) {
  const query = read((await searchParams).q);
  const t = await serverT(), spanish = await currentLocale() === 'es';
  const { categories, products } = getCatalog();
  // A cabinet code opens that exact cabinet, once for each color it comes in.
  const shopItems = await visitorItems() ?? [];
  const coded = findByCode(shopItems, query).filter(({ option }) => option);
  const items = products.map((product) => ({ ...(spanish ? SPANISH.item : toSearchItem)(product), fills: fillsFrame(product.category, product.images[0]) }));
  const found = coded.length ? [] : findProducts(items, query);
  // Pages that answer a question, such as "hours", and cabinet sizes called what was typed, such as "vanity".
  const codes = searchCodes(shopItems), pages = sitePages(shopEnabled(), Boolean(shopEnabled() && (getStoreSettings().delivery || getStoreSettings().returns)));
  const index = { items, terms: [], codes: spanish ? codesInSpanish(codes) : codes, pages: spanish ? pagesInSpanish(pages) : pages };
  const meant = query ? meantQuery(index, query) : '';
  const answers = findPages(index.pages, meant), named = coded.length || found.length ? [] : findNamed(index.codes, meant).slice(0, 24);
  const count = coded.length || found.length || named.length || answers.length;
  return <main id="main-content" className="page-main"><div className={`section ${styles.page}`}>
    <header className={styles.heading}><h1>{!query ? t('Search') : count ? t('Results for “{query}”', { query }) : t('Nothing found for “{query}”', { query })}</h1><p>{coded.length ? (coded.length === 1 ? t('{name} comes in 1 color.', { name: optionName(t, coded[0].option) }) : t('{name} comes in {count} colors.', { name: optionName(t, coded[0].option), count: coded.length })) : found.length ? (found.length === 1 ? t('1 product') : t('{count} products', { count: found.length })) : named.length ? t('Choose a size to see the colors it comes in.') : answers.length ? '' : <>{t('Try another word, or choose a collection.')} <Link href="/quote?type=general" className="text-link">{t('Or ask us if we carry it')}</Link></>}</p></header>
    {answers.length > 0 && <ul className={styles.answers} aria-label={t('Pages')}>{answers.map(({ label, href }) => <li key={href}><Link href={href} className="button button-outline">{label}</Link></li>)}</ul>}
    {coded.length ? <><ul className={`${styles.grid} ${styles.results}`}>{coded.map(({ id, href, productName: product, option, code, image }, index) => <li key={id}><Link href={href} className={styles.result}><span className={styles.photo}><SiteImage src={image} alt="" fill sizes="(max-width: 800px) 32vw, 20vw" priority={index < 2}/></span><h2>{productName(t, product)}</h2><p className={styles.kind}>{optionName(t, option)}<br/>{code}</p></Link></li>)}</ul><p className={styles.after}><Link href="/order" className="text-link">{t('Have a whole list? Order by code')}</Link></p></>
      : found.length ? <ul className={`${styles.grid} ${styles.results}`}>{found.map(({ slug, name, model, colors = [], note, image, fills }, index) => <li key={slug}><Link href={hrefFor(slug, colors, query, spanish)} className={styles.result}><ViewTransition name={`photo-${slug}`} share="grow" default="none"><span className={styles.photo} data-fill={fills}><SiteImage src={image} alt="" fill sizes={fills ? '(max-width: 800px) 44vw, 22vw' : '(max-width: 800px) 32vw, 20vw'} priority={index < 2}/></span></ViewTransition><h2>{name}</h2><p className={styles.kind}>{model ?? note}</p></Link></li>)}</ul>
      : named.length ? <ul className={styles.answers}>{named.map(({ code, option }) => <li key={code}><Link href={`/search?q=${encodeURIComponent(code)}`} className="button button-outline">{code} {option}</Link></li>)}</ul>
      : answers.length ? null
      : <ul className={`${styles.grid} ${styles.results}`}>{categories.map(({ slug, name }) => <li key={slug}><Link href={`/collections/${slug}`} className="button button-outline">{t(name)}</Link></li>)}</ul>}
  </div></main>;
}
