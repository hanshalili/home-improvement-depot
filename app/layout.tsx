import type { Metadata, Viewport } from 'next';
import { QuoteProvider } from '@/components/quote-provider';
import { SiteHeader } from '@/components/site-header';
import { getStoreSettings } from '@/lib/server/store-settings';
import { NO_SETTINGS } from '@/lib/store-settings';
import { shownFacts } from '@/lib/server/store-examples';
import { ProblemReports } from '@/components/problem-reports';
import { FreshFiles } from '@/components/fresh-files';
import { PageProgress } from '@/components/page-progress';
import { PageTop } from '@/components/page-top';
import { SmoothLoading } from '@/components/smooth-loading';
import { Suspense } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { getSiteOrigin, indexingEnabled, privatePath, publicPath } from '@/lib/site';
import { LanguageProvider } from '@/components/language';
import { currentLocale, serverT, spanishEnabled, wordsFor } from '@/lib/server/language';
import { headers } from 'next/headers';
import { routeStructuredData, serializeStructuredData } from '@/lib/seo';
import { measurementId } from '@/lib/analytics';
import { CartDrawer } from '@/components/cart-drawer';
import { AnalyticsConsentControl } from '@/components/analytics-consent';
import { botCheckKey } from '@/lib/server/bot-check';
import { currentCustomer } from '@/lib/server/customer-session';
import { accountsEnabled, shopEnabled } from '@/lib/server/shop';
import { getCatalog, getCategory, getProduct } from '@/lib/catalog';
import { productMenu } from '@/lib/menu';
import { EARLY_TAP } from '@/lib/early-tap';
import { OwnerView } from '@/components/owner-view';
import { ownerView } from '@/lib/server/owner-view';
import './globals.css';
export const dynamic = 'force-dynamic';
const TITLE = { default: 'Home Improvement Depot — A space to call your own', template: '%s | Home Improvement Depot' };
const baseMetadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  description: 'Explore cabinets, countertops, flooring, fixtures and more. Thoughtfully chosen home improvements and free kitchen and bathroom design in El Centro, California.',
  openGraph: { type: 'website', locale: 'en_US', siteName: 'Home Improvement Depot' },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff' };
export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders=await headers(); const path=publicPath(requestHeaders.get('x-site-pathname') || '/');
  const index=indexingEnabled()&&!privatePath(path);
  const t=await serverT();
  return {...baseMetadata,title:{...TITLE,default:t(TITLE.default)},alternates:privatePath(path)?undefined:{canonical:new URL(path,getSiteOrigin()).href},robots:{index,follow:index},openGraph:privatePath(path)?undefined:{...baseMetadata.openGraph,url:new URL(path,getSiteOrigin()).href,images:[{url:'/media/hero-showroom.jpg',alt:'Home Improvement Depot showroom in El Centro'}]}};
}
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const requestHeaders=await headers(); const nonce=requestHeaders.get('x-nonce') || '';
  const path=publicPath(requestHeaders.get('x-site-pathname') || '/');
  const product=path.startsWith('/products/')?getProduct(path.split('/')[2]):undefined;
  const category=path.startsWith('/collections/')?getCategory(path.split('/')[2]):undefined;
  const structured=routeStructuredData(path,getSiteOrigin(),product,category);
  const analyticsId=measurementId(process.env.GA_MEASUREMENT_ID || process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);
  const locale=await currentLocale(); const t=await serverT();
  const menu=productMenu(getCatalog());
  const settings=shopEnabled()?getStoreSettings():NO_SETTINGS, facts=await shownFacts();
  const shop=shopEnabled()?{account:accountsEnabled()?{signedIn:Boolean(await currentCustomer()),botKey:botCheckKey()}:{signedIn:false,botKey:null,soon:true}}:null;
  const owner=await ownerView();
  const page=<><SiteHeader menu={menu} shop={shop} facts={facts}/>{children}<SiteFooter shop={Boolean(shop)} text={settings.textNumber} facts={facts}/></>;

  return <html lang={locale} data-scroll-behavior="smooth"><body>{shop&&<script nonce={nonce} dangerouslySetInnerHTML={{__html:EARLY_TAP}}/>}<LanguageProvider locale={locale} words={wordsFor(locale)} offered={spanishEnabled()}><QuoteProvider>{structured.length>0&&<script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{__html:serializeStructuredData(structured)}}/>}<a className="skip-link" href="#main-content">{t('Skip to content')}</a>{owner?<OwnerView data={owner}>{page}</OwnerView>:page}<ProblemReports/><FreshFiles/><SmoothLoading/><PageTop/><Suspense><PageProgress/></Suspense>{shop&&<CartDrawer/>}<AnalyticsConsentControl id={analyticsId} nonce={nonce}/></QuoteProvider></LanguageProvider></body></html>;
}
