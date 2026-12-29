import { notFound } from 'next/navigation';
import styles from '@/components/shop.module.css';
import { serverT } from '@/lib/server/language';
import { accountsEnabled } from '@/lib/server/shop';

/** The heading every account page shares. The pages do not exist while accounts are off. */
export async function AccountPage({ first, second, children }: { first: string; second: string; children: React.ReactNode }) {
  if (!accountsEnabled()) notFound();
  const t = await serverT();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{t(first)} <em>{t(second)}</em></h1></section>
    <section className="section catalog-section">{children}</section>
  </main>;
}
