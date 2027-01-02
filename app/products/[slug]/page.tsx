import Link from 'next/link';
import { currentLocale, serverT } from '@/lib/server/language';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCategory, getProduct, getProducts } from '@/lib/catalog';
import { factsOf } from '@/lib/browse';
import { pageTitle, productName } from '@/lib/names';
import { colorOf, readRequestedId } from '@/lib/requested-size';
import { ProductView } from '@/components/product-view';
import { CollectionRow } from '@/components/collection-row';
import { RecentlyViewed } from '@/components/recently-viewed';
import type { Finish, Series } from '@/components/product-view';
import type { Product } from '@/lib/types';
import { fillsFrame, PHOTO_SIZES } from '@/lib/photos';
import styles from '@/components/catalog.module.css';
import { getStoreSettings } from '@/lib/server/store-settings';
import { shownFacts, seesExamples } from '@/lib/server/store-examples';
import { isPlainSize } from '@/lib/shop';
import { EXAMPLE_LABEL, sellingUnit } from '@/lib/store-settings';
import { stockCheckedOn } from '@/lib/server/stock';
import { visitorItems } from '@/lib/server/customer-session';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ size?: string | string[] }> };

// Collections where the products differ mainly by how they look, so the others are offered as choices.
const FINISH_LABELS: Record<string, string> = { cabinets: 'Color', countertops: 'Pattern', flooring: 'Color', fixtures: 'Color' };
function finishesFor(product: Product): Finish[] {
  if (!FINISH_LABELS[product.category] || (product.category === 'fixtures' && !product.family)) return [];
  return getProducts().filter((other) => other.category === product.category && other.style === product.style && other.family === product.family).map(({ slug, name, category, images }) => ({ slug, name, image: images[0], fills: fillsFrame(category, images[0]) }));
}

/** Flooring comes in series of different thickness. Each series has its own colors, so choosing one opens its first floor. */
function seriesFor(product: Product): Series[] {
  if (product.category !== 'flooring' || !product.style) return [];
  const floors = getProducts().filter((other) => other.category === 'flooring' && other.style);
  return [...new Set(floors.map(({ style }) => style!))].map((style) => {
    const first = style === product.style ? product : floors.find((floor) => floor.style === style)!;
    return { name: style.replace(/ Series$/, ''), thickness: first.specifications.find(({ label }) => label === 'Total thickness')?.value.split(' (')[0] ?? '', slug: first.slug };
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> { const { slug } = await params; const product = getProduct(slug); const t = await serverT(); return { title: product ? pageTitle(t, product) : t('Product'), description: product?.description, openGraph: product ? { images: [{ url: product.images[0], alt: product.name }] } : undefined }; }
export default async function ProductPage({ params, searchParams }: Props) {
  const product = getProduct((await params).slug);
  if (!product) notFound();
  const { size } = await searchParams;
  const t = await serverT();
  const { id, slug, name, category, images, model } = product;
  // A product without words of its own has its collection's, which say nothing about it.
  const description = product.description === getCategory(product.category)?.description ? '' : product.description;
  // The store's own people see where a price will go on a product that has none yet.
  const examplePrice = await seesExamples();
  const items = (await visitorItems())?.filter((item) => item.productId === id) ?? null;
  // A price beside a whole size, such as 26" x 110", is for one piece of that size.
  const store = await shownFacts(), unit = items?.length && items.every(isPlainSize) ? 'piece' : sellingUnit(product.category, store);
  const requested = typeof size === 'string' ? readRequestedId(size) : null;
  const startSize = items?.find((item) => item.option && item.id === (requested?.productId ?? size))?.id;
  const isThis = requested?.productId === id || startSize;
  return <main id="main-content" className="page-main"><div className={`section ${styles.page}`}>
    <nav className="breadcrumbs" aria-label={t('Breadcrumb')}><Link href="/products">{t('All products')}</Link><span>/</span><Link href={`/collections/${product.category}`}>{t(product.categoryName)}</Link><span>/</span><span aria-current="page">{productName(t, name)}</span></nav>
    <ProductView key={`${slug} ${size}`} product={{ id, slug, name, category, description, images, model }} facts={[...(product.colors?.length === 1 ? [{ label: 'Color', value: product.colors[0] }] : []), ...factsOf(product, items?.length === 1 ? items[0].size : null), ...(unit ? [{ label: 'Sold by the', value: unit.startsWith('[') && store.examples.some((key) => key.endsWith('Unit')) ? `${unit} (${EXAMPLE_LABEL})` : unit }] : []), ...(examplePrice && !items?.some(({ price }) => price) ? [{ label: 'Price', value: `$000.00, trade price $000.00 (${EXAMPLE_LABEL})` }] : [])]} items={items} stockChecked={items && stockCheckedOn(id, await currentLocale())} text={items && getStoreSettings().textNumber} series={seriesFor(product)} finishes={finishesFor(product)} finishLabel={FINISH_LABELS[product.category]} photos={images.map((src) => ({ src, size: PHOTO_SIZES[src]?.slice(0, 2), fills: fillsFrame(product.category, src) }))} startSize={startSize} startMeasures={isThis ? requested?.measures : undefined} startColor={isThis && colorOf(product, requested?.color) ? requested?.color : undefined}/>
    <CollectionRow title={t('Other collections')} without={product.category}/>
    {/* Last, because it is only known once the page runs, and nothing should move when it arrives. */}
    <RecentlyViewed slug={slug}/>
  </div></main>;
}
