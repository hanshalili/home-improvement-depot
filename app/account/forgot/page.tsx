import type { Metadata } from 'next';
import { AccountForms } from '@/components/account-forms';
import styles from '@/components/account.module.css';
import { botCheckKey } from '@/lib/server/bot-check';
import { AccountPage } from '../frame';

export const metadata: Metadata = { title: 'Forgot your password?' };
export default function Page() { return <AccountPage first="Your" second="account."><div className={styles.card}><AccountForms start="forgot" botKey={botCheckKey()}/></div></AccountPage>; }
