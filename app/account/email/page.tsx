import { titled } from '@/lib/server/language';
import { AccountPage } from '../frame';
import { ConfirmNewEmail } from '@/components/account-links';

export const generateMetadata = titled({ title: 'Confirm your new email', referrer: 'no-referrer' });
export default function Page() { return <AccountPage first="Confirm your new" second="email."><ConfirmNewEmail/></AccountPage>; }
