import type { Metadata } from 'next';
import { AccountPage } from '../frame';
import { ConfirmNewEmail } from '@/components/account-links';

export const metadata: Metadata = { title: 'Confirm your new email', referrer: 'no-referrer' };
export default function Page() { return <AccountPage first="Confirm your new" second="email."><ConfirmNewEmail/></AccountPage>; }
