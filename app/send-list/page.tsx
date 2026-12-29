import type { Metadata } from 'next';
import styles from '@/components/order-by-code.module.css';
import { SendList } from '@/components/send-list';
import { getStoreSettings } from '@/lib/server/store-settings';
import { serverT } from '@/lib/server/language';
import { promiseText } from '@/lib/store-settings';
import { openShop } from '@/lib/server/customer-session';

export const metadata: Metadata = { title: 'Send us your list', description: 'Take a photo of your cabinet list or kitchen sketch, or add a PDF, and our team will prepare your quote.' };

export default async function SendListPage() {
  const { customer } = await openShop();
  const t = await serverT();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{t('Send us your list.')}</h1><p>{t('A photo, a PDF or a sketch on paper is enough. Our team will read it and prepare your quote.')}</p></section>
    <section className="section catalog-section"><SendList name={customer?.name ?? ''} email={customer?.email ?? ''} promise={promiseText(getStoreSettings(), t)}/></section>
  </main>;
}
