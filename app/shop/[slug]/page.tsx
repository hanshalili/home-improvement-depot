import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BuyBox } from '@/components/buy-box';
import { CabinetDrawing } from '@/components/cabinet-drawing';
import { ArrowIcon } from '@/components/icons';
import { ProductGallery } from '@/components/product-gallery';
import { ShopNotice } from '@/components/shop-notice';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';
import { inches, sizeOf } from '@/lib/shop';

type Props = { params: Promise<{ slug: string }> };
async function load({ params }: Props) {
  const { slug } = await params;
  const { customer, items } = await openShop();
  const item = items.find((candidate) => candidate.id === slug);
  if (!item?.size) notFound();
  return { customer, item, size: item.size };
}
export async function generateMetadata(props: Props): Promise<Metadata> { const { item } = await load(props); return { title: item.name }; }
export default async function ShopItemPage(props: Props) {
  const { customer, item, size } = await load(props);
  const facts = [['Cabinet type', size.group], ['Width', inches(size.width)], ['Depth', inches(size.depth)], ['Height', inches(size.height)], ['Finish', item.productName]];
  return <main id="main-content" className="page-main product-page"><div className="section catalog-section">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/shop">Shop cabinets</Link><span>/</span><span aria-current="page">{item.option}</span></nav>
    <div className={styles.detail}>
      <ProductGallery images={[item.image]} name={item.name} drawing={<CabinetDrawing name={item.name} size={size} labels/>}/>
      <div>
        <h1>{item.name}</h1>
        <p className={styles.sku}>Code {item.code}</p>
        <ul className={styles.facts}><li>{sizeOf(size)}</li>{item.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
        <dl className={styles.specs}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className={styles.links}><Link href="/quote?type=general" className="text-link">Ask a question <ArrowIcon/></Link><Link href={`/products/${item.productId}`} className="text-link">See the finish <ArrowIcon/></Link></div>
      </div>
      <BuyBox items={[item]}/>
    </div>
    <div style={{ marginTop: 48 }}><ShopNotice customer={customer} sample={item.sample}/></div>
  </div></main>;
}
