import { useT } from '@/components/language';
import Link from 'next/link';
import { ViewTransition } from 'react';
import type { ReactNode } from 'react';
import type { CatalogRow, View } from '@/lib/browse';
import { asksForColor } from '@/lib/requested-size';
import { cabinetOf, offerOf, sizeOf } from '@/lib/shop';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import styles from './catalog.module.css';
import { EditButton } from './owner-view';
import { PriceTag, StockSummary } from './price-tag';
import { QuoteButton } from './quote-button';
import { SiteImage } from './site-image';

/** The photo grows into the one on the product's page. A name may be on a page only once, so the many sizes of one product stay as they are. */
function Photo({ slug, single, children }: { slug: string; single: boolean; children: ReactNode }) {
  return single ? <ViewTransition name={`photo-${slug}`} share="grow" default="none">{children}</ViewTransition> : children;
}

/** One product or size, as a wide row or a card. Without the shop it can only be saved to a list. */
export function CatalogItem({ row: { product, choice }, view, priority = false }: { row: CatalogRow; view: View; priority?: boolean }) {
  const t = useT();
  const list = view === 'list';
  const offer = choice ? offerOf([choice]) : product.offer;
  const cabinet = cabinetOf(choice?.size);
  const name = choice?.option ? `${product.name} ${choice.option}` : product.name;
  const href = `/products/${product.slug}${choice?.option ? `?size=${choice.id}` : ''}`;
  const facts = choice?.size ? [sizeOf(choice.size), ...choice.details] : product.sizes && product.sizes.length > 1 ? [t('{count} sizes', { count: product.sizes.length }), ...product.facts] : product.facts;
  const choose = asksForColor(product) ? t('Choose a color') : t('Choose a size');
  const chooseName = asksForColor(product) ? t('Choose a color of {name}', { name }) : t('Choose a size of {name}', { name });
  return <article className={list ? styles.row : styles.card}>
    <Link href={href} className={styles.photo} aria-label={t('View {name}', { name })}>{cabinet ? <CabinetDrawing name={name} size={cabinet}/> : <Photo slug={product.slug} single={!choice?.option}><SiteImage src={product.images[0]} alt="" fill sizes={list ? '240px' : '(max-width: 800px) 50vw, 30vw'} priority={priority}/></Photo>}</Link>
    <div className={styles.about}>
      <p className={styles.kind}>{t(product.style || product.categoryName)}</p>
      <h2><Link href={href}>{name}</Link></h2>
      {choice?.code && <p className={styles.code}>{t('Code')} {choice.code}</p>}
      {list && facts.length > 0 && <ul>{facts.map((fact) => <li key={fact}>{fact.replace(/^([A-Za-z ]+): /, (whole, label: string) => `${t(label)}: `)}</li>)}</ul>}
      <EditButton id={product.id} name={name} size={choice?.option}/>
    </div>
    <div className={styles.buy}>
      {offer ? <><PriceTag price={offer.price} from={offer.from} small/><StockSummary stocks={offer.stocks} wait={offer.wait}/>{choice?.sample && <p className={styles.sample}>{t('Sample price')}</p>}{offer.id && !asksForColor(product) ? <AddToCart id={offer.id} name={name} quick={!list}/> : <Link href={href} className="button button-outline" aria-label={chooseName}>{choose}</Link>}</> : <QuoteButton product={product}/>}
    </div>
  </article>;
}
