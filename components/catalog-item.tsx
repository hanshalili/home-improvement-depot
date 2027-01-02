import { useT } from '@/components/language';
import Link from 'next/link';
import { useState, ViewTransition } from 'react';
import type { ReactNode } from 'react';
import type { CatalogRow, View } from '@/lib/browse';
import { factIn, itemName } from '@/lib/names';
import { asksForColor } from '@/lib/requested-size';
import { cabinetOf, codeLabel, isPlainSize, offerOf, sizeOf } from '@/lib/shop';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import styles from './catalog.module.css';
import { EditButton } from './owner-view';
import { PriceTag, StockSummary } from './price-tag';
import { QuoteButton } from './quote-button';
import { SiteImage } from './site-image';
import { whole } from './whole';

/** The photo grows into the one on the product's page. A name may be on a page only once, so the many sizes of one product stay as they are. */
function Photo({ slug, single, children }: { slug: string; single: boolean; children: ReactNode }) {
  const shot = <span className={styles.shot}>{children}</span>;
  return single ? <ViewTransition name={`photo-${slug}`} share="grow" update={{ layout: 'grow', default: 'none' }} default="none">{shot}</ViewTransition> : shot;
}

/** Their second photo shows something new: the floor in a room, the handle on a drawer. */
const SHOWN_IN_USE = ['flooring', 'hardware'];

/** How wide a photo is drawn here, so nobody waits for a larger copy than their screen can show. A door or a sink has space around it; a floor reaches the edges. */
const DRAWN = {
  list: { whole: '(max-width: 800px) 114px, 170px', fills: '(max-width: 800px) 190px, 240px' },
  grid: { whole: '(max-width: 800px) 32vw, (max-width: 1000px) 25vw, (max-width: 1699px) 20vw, 16vw', fills: '(max-width: 800px) 44vw, (max-width: 1000px) 29vw, (max-width: 1699px) 22vw, 18vw' },
};

/** One product or size, as a wide row or a card. Without the shop it can only be saved to a list. */
export function CatalogItem({ row: { product, choice }, view, priority = false }: { row: CatalogRow; view: View; priority?: boolean }) {
  const t = useT();
  const list = view === 'list';
  const offer = choice ? offerOf([choice]) : product.offer;
  const cabinet = cabinetOf(choice?.size);
  const name = itemName(t, { id: product.id, productName: product.name, option: choice?.option ?? '' });
  const href = `/products/${product.slug}${choice?.option ? `?size=${choice.id}` : ''}`;
  const facts = choice?.size ? [...(isPlainSize(choice) ? product.facts : [sizeOf(choice.size)]), ...choice.details] : product.sizes && product.sizes.length > 1 ? [t('{count} sizes', { count: product.sizes.length }), ...product.facts] : product.facts;
  // The line above the name already says the series.
  const told = facts.filter((fact) => !fact.startsWith('Series: '));
  const choose = asksForColor(product) ? t('Choose a color') : t('Choose a size');
  const [resting, setResting] = useState(false), [ready, setReady] = useState(false);
  const second = SHOWN_IN_USE.includes(product.category) ? product.images[1] : undefined;
  const chooseName = asksForColor(product) ? t('Choose a color of {name}', { name }) : t('Choose a size of {name}', { name });
  return <article className={list ? styles.row : styles.card}>
    <Link href={href} className={styles.photo} data-fill={product.fills} aria-label={t('View {name}', { name })} onPointerEnter={second ? (event) => { if (event.pointerType === 'mouse') setResting(true); } : undefined}>{cabinet ? <CabinetDrawing name={name} size={cabinet}/> : <Photo slug={product.slug} single={!choice?.option}>
      <SiteImage src={product.images[0]} alt="" fill sizes={DRAWN[view][product.fills ? 'fills' : 'whole']} priority={priority}/>
      {second && resting && <SiteImage src={second} alt="" fill sizes={list ? '240px' : '30vw'} className={styles.second} ready={ready} onReady={() => setReady(true)}/>}
    </Photo>}</Link>
    <div className={styles.about}>
      <p className={styles.kind}>{t(product.style || product.categoryName)}</p>
      <h2><Link href={href}>{whole(name)}</Link></h2>
      {choice?.code && <p className={styles.code}>{t(codeLabel(product.category))} {choice.code}</p>}
      {list && told.length > 0 && <ul>{told.map((fact) => <li key={fact}>{whole(factIn(t, fact))}</li>)}</ul>}
      <EditButton id={product.id} name={name} size={choice?.option}/>
    </div>
    <div className={styles.buy}>
      {offer ? <><PriceTag price={offer.price} from={offer.from} small/><StockSummary stocks={offer.stocks} wait={offer.wait}/>{choice?.sample && <p className={styles.sample}>{t('Sample price')}</p>}{offer.stocks.join() === 'out-of-stock' ? <Link href="/quote?type=general" className="button button-outline" aria-label={t('Ask about {name}', { name })}>{t('Ask about it')}</Link> : offer.id && !asksForColor(product) ? <AddToCart id={offer.id} name={name} quick={!list}/> : <Link href={href} className="button button-outline" aria-label={chooseName}>{choose}</Link>}</> : <QuoteButton product={product}/>}
    </div>
  </article>;
}
