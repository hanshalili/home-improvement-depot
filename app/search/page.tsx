import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteImage } from '@/components/site-image';
import styles from '@/components/catalog.module.css';
import { getCatalog } from '@/lib/catalog';
import { findProducts, toSearchItem } from '@/lib/search';

type Props = { searchParams: Promise<{ q?: string | string[] }> };
const read = (q?: string | string[]) => (typeof q === 'string' ? q : '').trim().slice(0, 200);
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> { const query = read((await searchParams).q); return { title: query ? `Results for ${query}` : 'Search', robots: { index: false } }; }

export default async function SearchPage({ searchParams }: Props) {
  const query = read((await searchParams).q);
  const { categories, products } = getCatalog();
  const found = findProducts(products.map(toSearchItem), query);
  return <main id="main-content" className="page-main"><div className={`section ${styles.page}`}>
    <header className={styles.heading}><h1>{!query ? 'Search' : found.length ? `Results for “${query}”` : `Nothing found for “${query}”`}</h1><p>{found.length ? `${found.length} ${found.length === 1 ? 'product' : 'products'}` : 'Try another word, or choose a collection.'}</p></header>
    {found.length ? <ul className={`${styles.grid} ${styles.results}`}>{found.map(({ slug, name, note, image }, index) => <li key={slug}><Link href={`/products/${slug}`} className={styles.result}><span className={styles.photo}><SiteImage src={image} alt="" fill sizes="(max-width: 700px) 46vw, 300px" priority={index < 2}/></span><h2>{name}</h2><p className={styles.kind}>{note}</p></Link></li>)}</ul>
      : <ul className={`${styles.grid} ${styles.results}`}>{categories.map(({ slug, name }) => <li key={slug}><Link href={`/collections/${slug}`} className="button button-outline">{name}</Link></li>)}</ul>}
  </div></main>;
}
