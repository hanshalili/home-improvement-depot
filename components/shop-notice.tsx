import Link from 'next/link';
import type { Customer } from '@/lib/server/customers';
import styles from './shop.module.css';

export function ShopNotice({ customer, sample }: { customer: Customer | null; sample: boolean }) {
  return <div className={styles.notices}>
    {sample && <p className={styles.sample}><strong>Test shop.</strong> Sizes, stock and prices are samples, not the store’s real ones.</p>}
    <p>{!customer ? <><Link href="/account">Sign in</Link> to see your own prices.</> : customer.discountPercent > 0 ? <>Signed in as {customer.name}. Your {customer.levelName ? `${customer.levelName} ` : ''}discount is <strong>{customer.discountPercent}%</strong>.</> : <>Signed in as {customer.name}. You are seeing regular prices.</>}</p>
  </div>;
}
