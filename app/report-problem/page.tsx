import { serverT } from '@/lib/server/language';
import type { Metadata } from 'next';
import styles from '@/components/order-by-code.module.css';
import { SendList } from '@/components/send-list';
import { openShop } from '@/lib/server/customer-session';

export const metadata: Metadata = { title: 'Report a problem with an order', description: 'Tell us about a damaged, missing or wrong piece and add a photo. Our team will contact you.' };

export default async function ReportProblemPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { customer } = await openShop();
  const t = await serverT();
  const { order } = await searchParams;
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{t('Report a problem.')}</h1><p>{t('Something arrived damaged, missing or wrong? Tell us here and add a photo if you can. Our team will contact you about it.')}</p></section>
    <section className="section catalog-section"><SendList problem name={customer?.name ?? ''} email={customer?.email ?? ''} promise="" reference={typeof order === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(order) ? order : ''}/></section>
  </main>;
}
