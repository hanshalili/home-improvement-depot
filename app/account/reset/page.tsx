import type { Metadata } from 'next';
import { AccountPage } from '../frame';
import { ResetPassword } from '@/components/account-links';

export const metadata: Metadata = { title: 'Choose a new password', referrer: 'no-referrer' };
export default function Page() { return <AccountPage first="Choose a new" second="password."><ResetPassword/></AccountPage>; }
