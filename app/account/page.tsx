import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountForms, SignOutButton } from '@/components/account-forms';
import { ArrowIcon } from '@/components/icons';
import styles from '@/components/shop.module.css';
import { openShop } from '@/lib/server/customer-session';
import { accountsEnabled } from '@/lib/server/shop';
import { notFound } from 'next/navigation';

export const metadata: Metadata = { title: 'Your account' };
export default async function AccountPage() {
  if (!accountsEnabled()) notFound();
  const { customer } = await openShop();
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>Your <em>account.</em></h1></section>
    <section className="section catalog-section">{customer ? <div className={styles.profile}>
      <p>{customer.name}, {customer.email}</p>
      <p className={styles.discount}>{customer.discountPercent > 0 ? `${customer.discountPercent}% off` : 'Regular prices'}</p>
      {customer.levelName && <p>Your level is {customer.levelName}.</p>}
      <p>{customer.discountPercent > 0 ? 'The store set this discount for you. It is already in every price you see.' : 'The store has not set a discount for this account.'}</p>
      <div className="button-row" style={{ marginTop: 30 }}><Link href="/products" className="button button-primary">Shop all products <ArrowIcon/></Link><SignOutButton/></div>
    </div> : <AccountForms/>}</section>
  </main>;
}
