import Link from 'next/link';
import type { CatalogRow, View } from '@/lib/browse';
import { asksForColor, asksForSize } from '@/lib/requested-size';
import { cabinetOf, offerOf, sizeOf } from '@/lib/shop';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import styles from './catalog.module.css';
import { PriceTag, StockSummary } from './price-tag';
import { QuoteButton } from './quote-button';
import { SiteImage } from './site-image';

/** One product or size, as a wide row or a card. Without the shop it can only be saved to a list. */
export function CatalogItem({ row: { product, choice }, view, priority = false }: { row: CatalogRow; view: View; priority?: boolean }) {
  const list = view === 'list';
  const offer = choice ? offerOf([choice]) : product.offer;
  const cabinet = cabinetOf(choice?.size);
  const name = choice?.option ? `${product.name} ${choice.option}` : product.name;
  const href = `/products/${product.slug}${choice?.option ? `?size=${choice.id}` : ''}`;
  const facts = choice?.size ? [sizeOf(choice.size), ...choice.details] : product.sizes && product.sizes.length > 1 ? [`${product.sizes.length} sizes`, ...product.facts] : product.facts;
  const choose = asksForColor(product) ? 'Choose a color' : 'Choose a size';
  return <article className={list ? styles.row : styles.card}>
    <Link href={href} className={styles.photo} aria-label={`View ${name}`}>{cabinet ? <CabinetDrawing name={name} size={cabinet}/> : <SiteImage src={product.images[0]} alt="" fill sizes={list ? '240px' : '(max-width: 800px) 50vw, 30vw'} priority={priority}/>}</Link>
    <div className={styles.about}>
      <p className={styles.kind}>{product.style || product.categoryName}</p>
      <h2><Link href={href}>{name}</Link></h2>
      {choice?.code && <p className={styles.code}>Code {choice.code}</p>}
      {list && facts.length > 0 && <ul>{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>}
    </div>
    <div className={styles.buy}>
      {offer ? <><PriceTag price={offer.price} from={offer.from} small/><StockSummary stocks={offer.stocks} wait={offer.wait}/>{choice?.sample && <p className={styles.sample}>Sample price</p>}{offer.id && !asksForColor(product) && (choice || product.sizes || !asksForSize(product)) ? <AddToCart id={offer.id} name={name} quick={!list}/> : <Link href={href} className="button button-outline" aria-label={`${choose} of ${name}`}>{choose}</Link>}</> : <QuoteButton product={product}/>}
    </div>
  </article>;
}
