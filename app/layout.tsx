import type { Metadata, Viewport } from 'next';
import { QuoteProvider } from '@/components/quote-provider';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { getSiteOrigin, indexingEnabled, privatePath, publicPath } from '@/lib/site';
import { headers } from 'next/headers';
import { routeStructuredData, serializeStructuredData } from '@/lib/seo';
import { measurementId } from '@/lib/analytics';
import { CartDrawer } from '@/components/cart-drawer';
import { AnalyticsConsentControl } from '@/components/analytics-consent';
import { currentCustomer } from '@/lib/server/customer-session';
import { shopEnabled } from '@/lib/server/shop';
import { getCatalog, getCategory, getProduct } from '@/lib/catalog';
import { productMenu, SHOWROOM_MENU } from '@/lib/menu';
import './globals.css';
export const dynamic = 'force-dynamic';
const baseMetadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: { default: 'Home Improvement Depot — A space to call your own', template: '%s | Home Improvement Depot' },
  description: 'Explore cabinets, countertops, flooring, fixtures and more. Thoughtfully chosen home improvements and free kitchen and bathroom design in El Centro, California.',
  openGraph: { type: 'website', locale: 'en_US', siteName: 'Home Improvement Depot' },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff' };
export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders=await headers(); const path=publicPath(requestHeaders.get('x-site-pathname') || '/');
  const index=indexingEnabled()&&!privatePath(path);
  return {...baseMetadata,alternates:privatePath(path)?undefined:{canonical:new URL(path,getSiteOrigin()).href},robots:{index,follow:index},openGraph:privatePath(path)?undefined:{...baseMetadata.openGraph,url:new URL(path,getSiteOrigin()).href,images:[{url:'/media/hero-showroom.jpg',alt:'Home Improvement Depot showroom in El Centro'}]}};
}
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const requestHeaders=await headers(); const nonce=requestHeaders.get('x-nonce') || '';
  const path=publicPath(requestHeaders.get('x-site-pathname') || '/');
  const product=path.startsWith('/products/')?getProduct(path.split('/')[2]):undefined;
  const category=path.startsWith('/collections/')?getCategory(path.split('/')[2]):undefined;
  const structured=routeStructuredData(path,getSiteOrigin(),product,category);
  const analyticsId=measurementId(process.env.GA_MEASUREMENT_ID || process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);
  const menu=[...productMenu(getCatalog()),SHOWROOM_MENU];
  if(shopEnabled())menu[0]?.groups.unshift({label:'Shop',links:[{label:'Sizes and prices',href:'/shop'}]});
  const shop=shopEnabled()?{signedIn:Boolean(await currentCustomer())}:null;

  return <html lang="en" data-scroll-behavior="smooth"><body><QuoteProvider>{structured.length>0&&<script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{__html:serializeStructuredData(structured)}}/>}<a className="skip-link" href="#main-content">Skip to content</a><SiteHeader menu={menu} shop={shop}/>{children}<SiteFooter/>{shop&&<CartDrawer/>}<AnalyticsConsentControl id={analyticsId} nonce={nonce}/></QuoteProvider></body></html>;
}
