import type { Metadata } from 'next';
import { ShopList } from '@/components/shop-list';
import { ShopNotice } from '@/components/shop-notice';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';

export const metadata: Metadata = { title: 'Shop cabinets' };
export default async function ShopPage() {
  const { customer, items } = await openShop();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{items[0]?.lineName || 'Cabinets'} <em>by size.</em></h1></section>
    <section className="section catalog-section"><ShopNotice customer={customer}/><ShopList items={items}/></section>
  </main>;
}
