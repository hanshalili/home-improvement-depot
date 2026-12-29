import { notFound } from 'next/navigation';
import styles from '@/components/shop.module.css';
import { serverT } from '@/lib/server/language';
import { accountsEnabled, shopEnabled } from '@/lib/server/shop';

/** The heading every account page shares. While accounts are off only the first page exists, to say they are coming. */
export async function AccountPage({ first, second, children, soon = false }: { first: string; second: string; children: React.ReactNode; soon?: boolean }) {
  if (!accountsEnabled() && !(soon && shopEnabled())) notFound();
  const t = await serverT();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>{t(first)} <em>{t(second)}</em></h1></section>
    <section className="section catalog-section">{children}</section>
  </main>;
}
