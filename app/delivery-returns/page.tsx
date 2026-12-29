import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { serverT } from '@/lib/server/language';
import { shownFacts } from '@/lib/server/store-examples';
import { ExampleTag } from '@/components/example-tag';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Delivery and returns', description: 'How Home Improvement Depot in El Centro delivers orders, and what can be returned.', alternates: { canonical: '/delivery-returns' } };

/** The store's own words. The page does not exist until the store has written at least one of the two. */
export default async function DeliveryReturnsPage() {
  const t = await serverT(), facts = await shownFacts();
  if (!facts.delivery && !facts.returns) notFound();
  const example = (key: 'delivery' | 'returns') => facts.examples.includes(key) && <p><ExampleTag/></p>;
  return <main id="main-content" className="page-main"><article className="section prose-page"><p className="eyebrow">{t('GOOD TO KNOW')}</p><h1>{t('Delivery and returns')}</h1>
    {facts.delivery && <><h2>{t('Delivery')}</h2><p className="policy-text">{facts.delivery}</p>{example('delivery')}</>}
    {facts.returns && <><h2>{t('Returns')}</h2><p className="policy-text">{facts.returns}</p>{example('returns')}</>}
    <p><Link href="/contact" className="text-link">{t('Questions? Talk to our team')}</Link></p>
  </article></main>;
}
