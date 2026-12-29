import type { Metadata } from 'next';
import { CartView } from '@/components/cart-view';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';
import { getStoreSettings } from '@/lib/server/store-settings';
import { serverT } from '@/lib/server/language';
import { promiseText } from '@/lib/store-settings';
import { accountsEnabled } from '@/lib/server/shop';

export const metadata: Metadata = { title: 'Your cart' };
export default async function CartPage() {
  await openShop();
  const t = await serverT();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{t('Your')} <em>{t('cart.')}</em></h1></section>
    <section className="section catalog-section"><CartView accounts={accountsEnabled()} promise={promiseText(getStoreSettings(), t)} reviewUrl={getStoreSettings().reviewUrl}/></section>
  </main>;
}
