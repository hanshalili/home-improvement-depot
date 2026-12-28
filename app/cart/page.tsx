import type { Metadata } from 'next';
import { CartView } from '@/components/cart-view';
import { ShopNotice } from '@/components/shop-notice';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';

export const metadata: Metadata = { title: 'Your cart' };
export default async function CartPage() {
  const { customer, items } = await openShop();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>Your <em>cart.</em></h1></section>
    <section className="section catalog-section"><ShopNotice customer={customer}/><CartView items={items}/></section>
  </main>;
}
