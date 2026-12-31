import { serverT } from '@/lib/server/language';
import type { Metadata } from 'next';
import { SavedOrders } from '@/components/saved-orders';
import styles from '@/components/saved-orders.module.css';
import { openShop } from '@/lib/server/customer-session';

export const metadata: Metadata = { title: 'Saved orders', robots: { index: false } };

export default async function OrdersPage() {
  await openShop();
  const t = await serverT();
  return <main id="main-content" className="page-main whole-window">
    <section className={`page-heading section ${styles.heading}`}><h1>{t('Saved orders.')}</h1><p>{t('Your orders by job name or PO number, ready to order again. They are kept only on this device, without your name or contact details. Prices are always today’s.')}</p></section>
    <section className="section catalog-section"><SavedOrders/></section>
  </main>;
}
