import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountForms, SignOutButton } from '@/components/account-forms';
import { AccountsSoon } from '@/components/account-menu';
import { AccountSettings } from '@/components/account-settings';
import { TradeForm } from '@/components/trade-form';
import { ArrowIcon } from '@/components/icons';
import account from '@/components/account.module.css';
import styles from '@/components/shop.module.css';
import { botCheckKey } from '@/lib/server/bot-check';
import { openShop } from '@/lib/server/customer-session';
import { serverT } from '@/lib/server/language';
import { accountsEnabled, shopMode } from '@/lib/server/shop';
import { AccountPage } from './frame';

export const metadata: Metadata = { title: 'Your account' };
export default async function Page() {
  if (!accountsEnabled()) return <AccountPage first="Your" second="account." soon><div className={account.card}><AccountsSoon/></div></AccountPage>;
  const { customer } = await openShop();
  const t = await serverT(), off = customer?.discountPercent ?? 0;
  // The public site has no prices yet, so it does not talk about regular ones.
  const prices = off > 0 || shopMode() === 'preview';
  return <AccountPage first="Your" second="account.">{customer ? <><div className={styles.profile}>
      <p>{customer.name}, {customer.email}</p>
      {prices && <p className={styles.discount}>{off > 0 ? t('{percent}% off', { percent: off }) : t('Regular prices')}</p>}
      {customer.trade?.status === 'approved' && <p>{t('Trade account for {company}.', { company: customer.trade.company })}</p>}
      {customer.levelName && <p>{t('Your level is {level}.', { level: customer.levelName })}</p>}
      {prices && <p>{off > 0 ? t('The store set this discount for you. It is already in every price you see.') : t('The store has not set a discount for this account.')}</p>}
      <div className="button-row" style={{ marginTop: 30 }}><Link href="/products" className="button button-primary">{t('Shop all products')} <ArrowIcon/></Link><SignOutButton/></div>
    </div>
    <AccountSettings name={customer.name} email={customer.email} phone={customer.phone}/>
    <div className={styles.profile}>{off === 0 && (customer.trade?.status === 'pending'
        ? <div className={styles.trade} role="status"><h2>{t('Your trade account request is with our team.')}</h2><p>{t('We received it for {company}. Your own prices appear here as soon as they approve it.', { company: customer.trade.company })}</p></div>
        : customer.trade?.status !== 'approved' && <div className={styles.trade}>{customer.trade && <p>{t('We could not approve your last request. Call us at (760) 688-4868, or ask again with more details.')}</p>}<TradeForm phone={customer.phone}/></div>)}
    </div></> : <><p className={styles.tradeNote}>{t('Contractor or dealer? Create an account, then ask for your own trade prices.')}</p><div className={account.card}><AccountForms botKey={botCheckKey()}/></div></>}</AccountPage>;
}
