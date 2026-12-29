import type { Metadata } from 'next';
import { CartView } from '@/components/cart-view';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';
import { getStoreSettings } from '@/lib/server/store-settings';
import { promiseText } from '@/lib/store-settings';
import { accountsEnabled } from '@/lib/server/shop';

export const metadata: Metadata = { title: 'Your cart' };
export default async function CartPage() {
  await openShop();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>Your <em>cart.</em></h1></section>
    <section className="section catalog-section"><CartView accounts={accountsEnabled()} promise={promiseText(getStoreSettings())}/></section>
  </main>;
}
