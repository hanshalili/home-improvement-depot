import Image from 'next/image';
import Link from 'next/link';
import type { Product } from '@/lib/types';
import { ArrowIcon } from './icons';
import { QuoteButton } from './quote-button';
export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  return <article className="product-card"><div className="product-card-media"><Link href={`/products/${product.slug}`} aria-label={`View ${product.name}`}><Image src={product.images[0]} alt={product.name} fill sizes="(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 33vw" priority={priority}/></Link><QuoteButton product={product} compact /></div><div className="product-card-meta"><p className="eyebrow">{product.style || product.categoryName}</p><Link href={`/products/${product.slug}`} className="product-title"><h3>{product.name}</h3><ArrowIcon /></Link></div></article>;
}
