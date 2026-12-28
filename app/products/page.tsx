import type { Metadata } from 'next';
import { getCatalog } from '@/lib/catalog';
import { CatalogBrowser } from '@/components/catalog-browser';
export const metadata: Metadata = { title: 'Explore the collections', description: 'Browse real cabinets, countertops, flooring, hardware, fixtures, and outdoor materials. Save your favorites and request a personal project quote.' };
export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ category?: string; q?: string }> }) {
  const { categories, products } = getCatalog(); const params = await searchParams;
  return <main id="main-content" className="page-main"><section className="page-heading section"><p className="eyebrow">THE COLLECTIONS</p><div className="page-heading-row"><h1>Consider<br/><em>every detail.</em></h1><p>Find the finish that feels right.<br/>Save what you love. Let’s take it from there.</p></div></section><section className="section catalog-section"><CatalogBrowser products={products} categories={categories} initialCategory={params.category} initialQuery={params.q}/></section></main>;
}
