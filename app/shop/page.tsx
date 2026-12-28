import type { Metadata } from 'next';
import { ShopList } from '@/components/shop-list';
import { ShopNotice } from '@/components/shop-notice';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';
import type { CabinetSize, ShopItem } from '@/lib/shop';

export const metadata: Metadata = { title: 'Cabinet sizes and prices' };
export default async function ShopPage() {
  const { customer, items } = await openShop();
  const sized = items.filter((item): item is ShopItem & { size: CabinetSize } => item.size !== null);
  const lines = new Set(sized.map((item) => item.productName));
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{lines.size === 1 ? sized[0].productName : 'Cabinets'} <em>by size.</em></h1></section>
    <section className="section catalog-section"><ShopNotice customer={customer} sample={sized.some((item) => item.sample)}/><ShopList items={sized}/></section>
  </main>;
}
