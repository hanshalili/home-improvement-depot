import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCatalog } from '@/lib/catalog';
import { summarize } from '@/lib/browse';
import { visitorItems } from '@/lib/server/customer-session';
import { offersByProduct } from '@/lib/server/shop';
import { CatalogBrowser } from '@/components/catalog-browser';
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> { const { slug } = await params; const category = getCatalog().categories.find((item) => item.slug === slug); return { title: category?.name || 'Collection', description: category?.description }; }
export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const catalog = getCatalog(); const category = catalog.categories.find((item) => item.slug === slug); if (!category) notFound();
  const items = await visitorItems(); const offers = items ? offersByProduct(items) : undefined;
  return <main id="main-content" className="page-main"><section className="category-hero"><SiteImage src={category.image} alt={`${category.name} inspiration`} fill priority sizes="100vw"/><div className="hero-shade"/><div><nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/products">Collections</Link><span>/</span><span aria-current="page">{category.name}</span></nav><p className="eyebrow">DETAILS TO BUILD AROUND</p><h1>{category.name}<span>.</span></h1><p>{category.description}</p></div></section><section className="section catalog-section"><CatalogBrowser products={summarize(catalog.products, offers)} categories={catalog.categories.map(({ slug: value, name }) => ({ slug: value, name }))} initialCategory={slug}/></section></main>;
}
