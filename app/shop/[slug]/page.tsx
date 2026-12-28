import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddToCart } from '@/components/add-to-cart';
import { CabinetDrawing } from '@/components/cabinet-drawing';
import { ArrowIcon } from '@/components/icons';
import { PriceTag } from '@/components/price-tag';
import { ProductGallery } from '@/components/product-gallery';
import { ShopNotice } from '@/components/shop-notice';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';
import { SHOP_PRODUCT_ID } from '@/lib/server/shop';
import { inches, sizeOf } from '@/lib/shop';

type Props = { params: Promise<{ slug: string }> };
async function load({ params }: Props) {
  const { slug } = await params;
  const { customer, items } = await openShop();
  const item = items.find((candidate) => candidate.slug === slug);
  if (!item) notFound();
  return { customer, item };
}
export async function generateMetadata(props: Props): Promise<Metadata> { const { item } = await load(props); return { title: `${item.lineName} ${item.name}` }; }
export default async function ShopItemPage(props: Props) {
  const { customer, item } = await load(props);
  const facts = [['Cabinet type', item.group], ['Width', inches(item.width)], ['Depth', inches(item.depth)], ['Height', inches(item.height)], ['Finish', item.lineName]];
  return <main id="main-content" className="page-main product-page"><div className="section catalog-section">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/shop">Shop cabinets</Link><span>/</span><span aria-current="page">{item.name}</span></nav>
    <div className={styles.detail}>
      <ProductGallery images={[item.image]} name={`${item.lineName} ${item.name}`} drawing={<CabinetDrawing item={item} labels/>}/>
      <div>
        <h1>{item.lineName} {item.name}</h1>
        <p className={styles.sku}>SKU {item.sku}</p>
        <ul className={styles.facts}><li>{sizeOf(item)}</li>{item.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
        <dl className={styles.specs}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className={styles.links}><Link href="/quote?type=general" className="text-link">Ask a question <ArrowIcon/></Link><Link href={`/products/${SHOP_PRODUCT_ID}`} className="text-link">See the finish <ArrowIcon/></Link></div>
      </div>
      <div className={styles.box}><p className={styles.available}>Available: <strong>In stock</strong> (sample)</p><PriceTag price={item.price}/><AddToCart sku={item.sku} name={item.name}/></div>
    </div>
    <div style={{ marginTop: 48 }}><ShopNotice customer={customer}/></div>
  </div></main>;
}
