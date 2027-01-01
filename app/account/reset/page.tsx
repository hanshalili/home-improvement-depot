import { titled } from '@/lib/server/language';
import { AccountPage } from '../frame';
import { ResetPassword } from '@/components/account-links';

export const generateMetadata = titled({ title: 'Choose a new password', referrer: 'no-referrer' });
export default function Page() { return <AccountPage first="Choose a new" second="password."><ResetPassword/></AccountPage>; }
