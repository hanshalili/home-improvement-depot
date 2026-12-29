import type { Metadata } from 'next';
import { AccountPage } from '../frame';
import { ConfirmAccount } from '@/components/account-links';

export const metadata: Metadata = { title: 'Confirm your email', referrer: 'no-referrer' };
export default function Page() { return <AccountPage first="Confirm your" second="email."><ConfirmAccount/></AccountPage>; }
