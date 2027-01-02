import { serverT } from '@/lib/server/language';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { ViewTransition } from 'react';
import { summarize, VIEW_COOKIE, VIEWS } from '@/lib/browse';
import { getCatalog } from '@/lib/catalog';
import { fillsFrame } from '@/lib/photos';
import { isPickupOnly } from '@/lib/quote';
import { visitorItems } from '@/lib/server/customer-session';
import type { Category } from '@/lib/types';
import { CatalogBrowser } from './catalog-browser';
import { CollectionRow } from './collection-row';
import styles from './catalog.module.css';
import { PickupNote } from './pickup-note';
import { SiteImage } from './site-image';

/** The same list for every collection, or for all of them. A collection opens with its photo, which grows out of its tile on the home page. */
export async function CatalogPage({ category }: { category?: Category }) {
  const t = await serverT();
  const { products } = getCatalog();
  const items = await visitorItems();
  const saved = (await cookies()).get(VIEW_COOKIE)?.value, liked = VIEWS.find((view) => view === saved);
  const shown = category ? products.filter((product) => product.category === category.slug) : products;
  return <main id="main-content" className="page-main">
    {category && <ViewTransition name={`collection-${category.slug}`} share="grow" default="none"><header className={styles.band} data-of={category.slug}>
      <SiteImage src={category.image} alt="" fill sizes="100vw" priority/>
      <nav className="breadcrumbs" aria-label={t('Breadcrumb')}><Link href="/products">{t('All products')}</Link><span>/</span><span aria-current="page">{t(category.name)}</span></nav>
      <div className={styles.bandCopy}><h1>{t(category.name)}</h1><p>{t(category.description)}</p></div>
    </header></ViewTransition>}
    <div className={`section ${styles.page}`}>
      {!category && <><header className={styles.heading}><h1>{t('All products')}</h1><p>{t('Cabinets, surfaces, and the finishing touches.')}</p></header><CollectionRow/></>}
      {category && isPickupOnly(category.slug) && <PickupNote/>}
      <CatalogBrowser key={category?.slug} liked={liked} products={summarize(shown, items ? Map.groupBy(items, (item) => item.productId) : undefined, fillsFrame)}/>
      {category && <CollectionRow title={t('Other collections')} without={category.slug}/>}
    </div>
  </main>;
}
