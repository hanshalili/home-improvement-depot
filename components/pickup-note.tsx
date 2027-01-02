'use client';
import { useT } from '@/components/language';
import Link from 'next/link';
import styles from './shop.module.css';

/** Countertops are picked up. Anyone who needs them delivered talks to the store first. `mixed` is for a cart that also holds other things. */
export function PickupNote({ mixed = false }: { mixed?: boolean }) {
  const t = useT();
  return <p className={styles.pickup}>{mixed ? t('The countertops in your cart are local pickup only.') : t('Local pickup only.')} <Link href="/contact">{t('Contact us to arrange delivery')}</Link></p>;
}
