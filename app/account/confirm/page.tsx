import { titled } from '@/lib/server/language';
import { AccountPage } from '../frame';
import { ConfirmAccount } from '@/components/account-links';

export const generateMetadata = titled({ title: 'Confirm your email', referrer: 'no-referrer' });
export default function Page() { return <AccountPage first="Confirm your" second="email."><ConfirmAccount/></AccountPage>; }
