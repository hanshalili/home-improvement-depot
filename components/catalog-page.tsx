import { serverT } from '@/lib/server/language';
import Link from 'next/link';
import { summarize } from '@/lib/browse';
import { getCatalog } from '@/lib/catalog';
import { visitorItems } from '@/lib/server/customer-session';
import type { Category } from '@/lib/types';
import { CatalogBrowser } from './catalog-browser';
import styles from './catalog.module.css';

/** The same list for every collection, or for all of them. */
export async function CatalogPage({ category }: { category?: Category }) {
  const t = await serverT();
  const { products } = getCatalog();
  const items = await visitorItems();
  const shown = category ? products.filter((product) => product.category === category.slug) : products;
  return <main id="main-content" className="page-main"><div className={`section ${styles.page}`}>
    {category && <nav className="breadcrumbs" aria-label={t('Breadcrumb')}><Link href="/products">{t('All products')}</Link><span>/</span><span aria-current="page">{t(category.name)}</span></nav>}
    <header className={styles.heading}><h1>{t(category?.name ?? 'All products')}</h1><p>{t(category?.description ?? 'Cabinets, surfaces, and the finishing touches.')}</p></header>
    <CatalogBrowser key={category?.slug} products={summarize(shown, items ? Map.groupBy(items, (item) => item.productId) : undefined)}/>
  </div></main>;
}
