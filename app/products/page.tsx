import type { Metadata } from 'next';
import { getCatalog } from '@/lib/catalog';
import { summarize } from '@/lib/browse';
import { visitorItems } from '@/lib/server/customer-session';
import { offersByProduct } from '@/lib/server/shop';
import { CatalogBrowser } from '@/components/catalog-browser';
export const metadata: Metadata = { title: 'Explore the collections', description: 'Browse real cabinets, countertops, flooring, hardware, fixtures, and outdoor materials. Save your favorites and request a personal project quote.' };
export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { categories, products } = getCatalog(); const params = await searchParams;
  const items = await visitorItems(); const offers = items ? offersByProduct(items) : undefined;
  return <main id="main-content" className="page-main"><section className="page-heading section"><p className="eyebrow">THE COLLECTIONS</p><div className="page-heading-row"><h1>Consider<br/><em>every detail.</em></h1><p>Find the finish that feels right.<br/>Save what you love. Let’s take it from there.</p></div></section><section className="section catalog-section"><CatalogBrowser key={JSON.stringify(params)} products={summarize(products, offers)} categories={categories.map(({ slug, name }) => ({ slug, name }))}/></section></main>;
}
