import Link from 'next/link';
import type { Customer } from '@/lib/server/customers';
import styles from './shop.module.css';

export function ShopNotice({ customer }: { customer: Customer | null }) {
  return <div className={styles.notices}>
    <p className={styles.sample}><strong>Test shop.</strong> Sizes, stock and prices are samples, not the store’s real ones.</p>
    <p>{!customer ? <><Link href="/account">Sign in</Link> to see your own prices.</> : customer.discountPercent > 0 ? <>Signed in as {customer.name}. Your discount is <strong>{customer.discountPercent}%</strong>.</> : <>Signed in as {customer.name}. You are seeing regular prices.</>}</p>
  </div>;
}
