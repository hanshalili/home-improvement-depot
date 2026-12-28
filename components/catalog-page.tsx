import Link from 'next/link';
import { summarize } from '@/lib/browse';
import { getCatalog } from '@/lib/catalog';
import { visitorItems } from '@/lib/server/customer-session';
import type { Category } from '@/lib/types';
import { CatalogBrowser } from './catalog-browser';
import styles from './catalog.module.css';

/** The same list for every collection, or for all of them. */
export async function CatalogPage({ category }: { category?: Category }) {
  const { categories, products } = getCatalog();
  const items = await visitorItems();
  const shown = category ? products.filter((product) => product.category === category.slug) : products;
  const counted = [{ slug: '', name: 'All products', count: products.length }, ...categories.map(({ slug, name }) => ({ slug, name, count: products.filter((product) => product.category === slug).length }))];
  return <main id="main-content" className="page-main"><div className={`section ${styles.page}`}>
    {category && <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/products">All products</Link><span>/</span><span aria-current="page">{category.name}</span></nav>}
    <header className={styles.heading}><h1>{category?.name ?? 'All products'}</h1><p>{category?.description ?? 'Cabinets, surfaces, and the finishing touches.'}</p></header>
    <CatalogBrowser key={category?.slug} products={summarize(shown, items ? Map.groupBy(items, (item) => item.productId) : undefined)} categories={counted} current={category?.slug}/>
  </div></main>;
}
