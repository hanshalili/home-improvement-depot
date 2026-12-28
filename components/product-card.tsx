import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import type { ProductSummary } from '@/lib/types';
import { AddToCart } from './add-to-cart';
import { ArrowIcon } from './icons';
import { PriceTag, StockSummary } from './price-tag';
import { QuoteButton } from './quote-button';
import styles from './shop.module.css';

/** With the shop on, a card has a price, stock and Add to cart. Otherwise it saves the product to a list. */
export function ProductCard({ product, priority = false }: { product: Omit<ProductSummary, 'color'>; priority?: boolean }) {
  const { offer } = product;
  const href = `/products/${product.slug}`;
  return <article className="product-card">
    <div className="product-card-media"><Link href={href} aria-label={`View ${product.name}`}><SiteImage src={product.images[0]} alt={product.name} fill sizes="(max-width: 800px) 50vw, 33vw" priority={priority}/></Link>{!offer && <QuoteButton product={product} compact/>}</div>
    <div className="product-card-meta"><p className="eyebrow">{product.style || product.categoryName}</p><Link href={href} className="product-title"><h3>{product.name}</h3><ArrowIcon/></Link></div>
    {offer && <div className={styles.cardOffer}><PriceTag price={offer.price} from={offer.from} small/><StockSummary stocks={offer.stocks} wait={offer.wait}/>{offer.id ? <AddToCart id={offer.id} name={product.name} quick/> : <Link href={href} className="button button-outline" aria-label={`Choose a size of ${product.name}`}>Choose a size</Link>}</div>}
  </article>;
}
