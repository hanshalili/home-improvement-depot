import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getProduct, getProducts } from '@/lib/catalog';
import { ProductGallery } from '@/components/product-gallery';
import { ProductCard } from '@/components/product-card';
import { QuoteButton } from '@/components/quote-button';
import { ArrowIcon } from '@/components/icons';
import { BuyBox } from '@/components/buy-box';
import { summarize } from '@/lib/browse';
import { visitorItems } from '@/lib/server/customer-session';
import { offersByProduct } from '@/lib/server/shop';
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> { const { slug } = await params; const product = getProduct(slug); return { title: product?.name || 'Product', description: product?.description, openGraph: product ? { images: [{ url: product.images[0], alt: product.name }] } : undefined }; }
export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const product = getProduct(slug); if (!product) notFound(); const related = getProducts().filter((item) => item.category === product.category && item.id !== product.id).slice(0, 3);
  const items = await visitorItems();
  const offers = items ? offersByProduct(items) : undefined;
  return <main id="main-content" className="page-main product-page"><div className="section"><nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/products">Collections</Link><span>/</span><Link href={`/collections/${product.category}`}>{product.categoryName}</Link><span>/</span><span aria-current="page">{product.name}</span></nav><div className="product-detail-grid"><ProductGallery images={product.images} name={product.name}/><div className="product-detail-info"><p className="eyebrow">{product.style || product.categoryName}</p><h1>{product.name}</h1><p className="product-description">{product.description}</p>{items ? <BuyBox items={items.filter((item) => item.productId === product.id)}/> : <><p className="price-note">Your project. Your personal quote.</p><QuoteButton product={product}/><Link href="/quote" className="text-link">View your selection <ArrowIcon/></Link></>}<div className="product-detail-note"><p>Let’s find the right fit.</p><span>Our team can help with sizing, finishes, pricing, and current availability. See materials in person at our El Centro showroom.</span></div>{product.specifications.length > 0 && <details className="specifications" open><summary>Product details</summary><dl>{product.specifications.map((spec, index) => <div key={`${spec.label}-${index}`}><dt>{spec.label}</dt><dd>{spec.value}</dd></div>)}</dl></details>}<Link href="/contact" className="text-link">See it at the showroom <ArrowIcon/></Link></div></div></div>{related.length > 0 && <section className="section related-section"><div className="section-heading"><div><p className="eyebrow">KEEP EXPLORING</p><h2>A few more possibilities.</h2></div><Link href={`/collections/${product.category}`} className="text-link">All {product.categoryName.toLowerCase()} <ArrowIcon/></Link></div><div className="product-grid">{summarize(related, offers).map((item) => <ProductCard key={item.id} product={item}/>)}</div></section>}</main>;
}
