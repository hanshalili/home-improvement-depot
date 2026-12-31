import { serverT } from '@/lib/server/language';
import Link from 'next/link';
import { SiteImage } from '@/components/site-image';
import type { Metadata } from 'next';
import { ArrowIcon } from '@/components/icons';
import { shownFacts } from '@/lib/server/store-examples';
import { ExampleTag } from '@/components/example-tag';
import type { StoreFacts } from '@/lib/store-settings';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Visit our El Centro showroom', description: 'Visit Home Improvement Depot at 3751 S Dogwood Rd, El Centro, CA 92243. Call (760) 688-4868 or request a project quote or design appointment.' };

export default async function ContactPage() {
  const t = await serverT();
  const facts = await shownFacts();
  const example = (key: keyof StoreFacts) => facts.examples.includes(key) && <ExampleTag/>;
  return <main id="main-content" className="page-main">
    <section className="section page-heading"><h1>{t('Come for a look.')}<br/><em>{t('Leave inspired.')}</em></h1></section>
    <section className="contact-layout section">
      <div className="contact-image"><SiteImage src="/media/hero-showroom.jpg" alt={t('Cabinet and countertop displays inside the Home Improvement Depot showroom')} fill sizes="(max-width: 800px) 110vw, 1240px" priority/></div>
      <div className="contact-information">
        <h2>{t('Find us')}<br/>{t('in El Centro.')}</h2>
        <address>{t('3751 S Dogwood Rd')}<br/>{t('El Centro, CA 92243')}</address>
        <a className="text-link" href="https://www.google.com/maps/search/?api=1&query=3751+S+Dogwood+Rd+El+Centro+CA+92243" target="_blank" rel="noopener noreferrer">{t('Get directions')} <ArrowIcon/></a>
        <div className="contact-block"><h3>{t('Let’s talk.')}</h3><a href="tel:+17606884868">(760) 688-4868</a><a href="mailto:hello@thehomeimprovementdepot.com">hello@thehomeimprovementdepot.com</a></div>
        {facts.hours ? <div className="contact-block"><h3>{t('Store hours')}</h3><p className="store-hours">{facts.hours}</p>{example('hours')}</div> : <div className="contact-block"><h3>{t('Plan your visit.')}</h3><p>{t('Call our team for current showroom hours before you head over. We serve El Centro and the Imperial Valley.')}</p></div>}
        {facts.reviewUrl && <div className="contact-block"><h3>{t('Been here before?')}</h3><a href={facts.reviewUrl} target="_blank" rel="noopener noreferrer">{t('Leave us a Google review')} ↗</a></div>}
        {facts.examples.length > 0 && <div className="contact-block example-box"><h3>Customer reviews</h3><p>Real reviews from Google can go here once the store has them. None are shown until then. <ExampleTag/></p></div>}
        <Link href="/quote?type=appointment" className="button button-primary">{t('Request a design appointment')} <ArrowIcon/></Link>
      </div>
    </section>
    <section className="section visit-callout"><h2>{t('Start the conversation.')}</h2><p>{t('Tell us a little about your project. We’ll help you find the next step.')}</p><Link href="/quote?type=general" className="button button-outline">{t('Send us a message')} <ArrowIcon/></Link></section>
  </main>;
}
