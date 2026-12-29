import type { Metadata } from 'next';
import { getProducts } from '@/lib/catalog';
import { shopEnabled } from '@/lib/server/shop';
import { getStoreSettings } from '@/lib/server/store-settings';
import { serverT } from '@/lib/server/language';
import { promiseText } from '@/lib/store-settings';
import { InquiryForm } from '@/components/inquiry-form';
export const metadata: Metadata = { title: 'Your selection & project quote', description: 'Turn your favorite finishes into the beginning of a project. Request a personal quote or a free design appointment.' };
export default async function QuotePage({ searchParams }: { searchParams: Promise<{ type?: string }> }) { const params = await searchParams; const t = await serverT(); return <main id="main-content" className="page-main"><section className="section page-heading compact-heading"><p className="eyebrow">{t('LET’S MAKE IT YOURS')}</p><h1>{t('A great place')}<br/><em>{t('to begin.')}</em></h1></section><section className="section inquiry-section"><InquiryForm promise={shopEnabled() ? promiseText(getStoreSettings(), t) : ''} shop={shopEnabled()} products={getProducts()} defaultType={params.type === 'appointment' ? 'appointment' : params.type === 'general' ? 'general' : 'quote'}/></section></main>; }
