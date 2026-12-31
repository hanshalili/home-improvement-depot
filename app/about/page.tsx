import { serverT } from '@/lib/server/language';
import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import type { Metadata } from 'next';
import siteContent from '@/data/site-content.json';
import { ArrowIcon } from '@/components/icons';
import { PhotoPanel } from '@/components/photo-panel';
import { Reveal } from '@/components/reveal';
export const metadata: Metadata = { title: 'Our story', description: 'Affordable, accessible quality for homes in El Centro and the Imperial Valley. Meet Home Improvement Depot and discover a personal approach to creating your home.' };

export default async function AboutPage() {
  const t = await serverT();
  return <main id="main-content">
    <section className="editorial-hero photo-storefront">
      <SiteImage src={siteContent.heroImages.about} alt={t('Home Improvement Depot showroom in El Centro')} fill sizes="(max-width: 800px) 65vh, 100vw" priority/><div className="hero-shade"/>
      <div className="editorial-hero-content"><h1>{t('A better home.')}<br/>{t('A little')} <em>{t('closer.')}</em></h1><p>{t('Good design belongs to everyone.')}</p></div>
    </section>
    <section className="section about-statement">
      <Reveal><h2>{t('Beautiful spaces shouldn’t')} <br/>{t('feel out of reach.')}</h2></Reveal>
      <div className="editorial-copy"><p>{t('At Home Improvement Depot, we’re focused on making quality home improvements both affordable and accessible. We bring cabinets, countertops, flooring, fixtures, and more together so you can find what your space needs.')}</p><p>{t('From one finishing touch to a kitchen or bathroom transformation, we’re here to help you explore the possibilities. Our El Centro showroom serves homeowners and projects across the Imperial Valley.')}</p></div>
    </section>
    <section className="split-feature">
      <div className="split-feature-image"><SiteImage src="/media/hero-kitchen.jpg" alt={t('Kitchen inspiration with natural materials and carefully considered details')} fill sizes="(max-width: 800px) 100vw, 50vw"/></div>
      <div className="split-feature-copy"><h2>{t('From your first idea')}<br/>{t('to the final detail.')}</h2><p>{t('Find a finish you love. Ask the questions you’ve been saving. Work through a layout with our design team. We believe the best place to begin is a conversation.')}</p><Link href="/design-services" className="text-link">{t('Explore free design services')} <ArrowIcon/></Link></div>
    </section>
    <PhotoPanel image="/media/hero-showroom.jpg" alt={t('Cabinet and countertop displays inside the Home Improvement Depot showroom')} title={`${t('Meet your next chapter')} ${t('in person.')}`} text={t('3751 S Dogwood Rd, El Centro, California.')} href="/contact" action={t('Plan your showroom visit')} focus="71% 50%"/>
  </main>;
}
