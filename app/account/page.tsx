import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountForms, SignOutButton } from '@/components/account-forms';
import { TradeForm } from '@/components/trade-form';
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
      {customer.trade?.status === 'approved' && <p>Trade account for {customer.trade.company}.</p>}
      {customer.levelName && <p>Your level is {customer.levelName}.</p>}
      <p>{customer.discountPercent > 0 ? 'The store set this discount for you. It is already in every price you see.' : 'The store has not set a discount for this account.'}</p>
      <div className="button-row" style={{ marginTop: 30 }}><Link href="/products" className="button button-primary">Shop all products <ArrowIcon/></Link><SignOutButton/></div>
      {customer.discountPercent === 0 && (customer.trade?.status === 'pending'
        ? <div className={styles.trade} role="status"><h2>Your trade account request is with our team.</h2><p>We received it for {customer.trade.company}. Your own prices appear here as soon as they approve it.</p></div>
        : customer.trade?.status !== 'approved' && <div className={styles.trade}>{customer.trade && <p>We could not approve your last request. Call us at <a href="tel:+17606884868">(760) 688-4868</a>, or ask again with more details.</p>}<TradeForm/></div>)}
    </div> : <><p className={styles.tradeNote}>Contractor or dealer? Create an account, then ask for your own trade prices.</p><AccountForms/></>}</section>
  </main>;
}
