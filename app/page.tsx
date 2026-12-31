import { serverT } from '@/lib/server/language';
import Link from 'next/link';
import { PhotoPanel } from '@/components/photo-panel';
import { ArrowIcon, PlusIcon } from '@/components/icons';
import { Reveal } from '@/components/reveal';
import { RoomPicker } from '@/components/room-picker';
import type { RoomFloor } from '@/components/room-picker';
import { SiteImage } from '@/components/site-image';
import { getCatalog } from '@/lib/catalog';
import { ViewTransition } from 'react';

/** Floors with a photo of them in a room, which is always their second one. */
function roomFloors(): RoomFloor[] {
  return getCatalog().products.flatMap(({ slug, name, category, style = '', images: [color, room], specifications }) => category === 'flooring' && room ? [{ slug, name, color, room, series: style, thickness: specifications.find(({ label }) => label === 'Total thickness')?.value.split(' (')[0] ?? '' }] : []);
}
/** The first room shows cabinets and a floor together. */
const FIRST_FLOOR = 'flooring-a003-luxury-vinyl-plank';

export default async function HomePage() {
  const t = await serverT();
  const { categories } = getCatalog(), floors = roomFloors();
  return <main id="main-content">
    <section className="home-hero">
      <SiteImage src="/media/hero-showroom.jpg" alt={t('Oak cabinets and a marble island in the Home Improvement Depot showroom')} fill priority sizes="(max-width: 800px) 70vh, max(100vw, 165vh)"/>
      <p className="eyebrow hero-location">{t('El Centro, California')}</p>
      <h1>{t('A space to')} <br/>{t('call')} <em>{t('your own.')}</em></h1>
      <div className="hero-bottom"><div><p>{t('Cabinets, surfaces, and the finishing touches. Bring your next chapter home.')}</p><Link href="/products" className="button button-primary">{t('Explore the collections')} <ArrowIcon/></Link></div><p className="hero-caption">{t('Your home. Your vision.')}<br/>{t('Our starting point.')}</p></div>
      <a href="#collections" className="hero-scroll">{t('Scroll to discover')} <ArrowIcon/></a>
    </section>
    <section className="section collections-section" aria-labelledby="collections">
      <div className="section-heading"><div><h2 id="collections">{t('Every room.')}<br/>{t('A new possibility.')}</h2></div><div className="section-heading-aside"><p>{t('From the first idea to the finishing touch. Find the pieces that feel like you.')}</p><Link href="/products" className="text-link">{t('View all collections')} <ArrowIcon/></Link></div></div>
      <Reveal className="collection-grid">{categories.map(({ slug, name, image }) => <ViewTransition key={slug} name={`collection-${slug}`} share="grow" default="none"><Link href={`/collections/${slug}`} className="collection-card">
      <SiteImage src={image} alt="" fill sizes="(max-width: 800px) 75vw, (max-width: 1700px) 640px, 780px"/><h3>{t(name)}</h3><span className="collection-arrow"><ArrowIcon/></span>
    </Link></ViewTransition>)}</Reveal></section>
    {floors.length > 2 && <RoomPicker floors={floors} start={FIRST_FLOOR}/>}
    <PhotoPanel image="/media/nsplsh_3b50ccdbc8c746e39d6c85579317ece7~mv2.jpg" alt={t('Kitchen with dark cabinets and a wood floor')} title={t('Free kitchen and bath design')} text={t('Bring your ideas. We help you plan the layout, materials, and finishes.')} href="/design-services" action={t('See how it works')}/>
    <PhotoPanel image="/media/37bc82_0d9eeed01513448ca9e1154834772beb~mv2.jpg" alt={t('The Home Improvement Depot store in El Centro')} title={t('Come see it in person')} text={t('3751 S Dogwood Rd, El Centro, California.')} href="/contact" action={t('Plan your visit')} storefront/>
    <section className="section faq-section"><div><h2>{t('Before you begin.')}</h2><Link href="/contact" className="text-link">{t('Talk to our team')} <ArrowIcon/></Link></div><div className="faq-list">{[{q:'Do you offer free design services?',a:'Yes. Our team offers free kitchen and bathroom design guidance. Visit the showroom or request a design appointment to talk through layouts, materials, and finishes.'},{q:'Where is the showroom?',a:'Find us at 3751 S Dogwood Rd, El Centro, CA 92243. We serve customers throughout the Imperial Valley. Call (760) 688-4868 before your visit for current opening hours.'},{q:'How do I get a price for my project?',a:'Browse our collections, add the products you like, and send a quote request. Our team can help with pricing, dimensions, finishes, and availability.'},{q:'Is a design appointment confirmed immediately?',a:'Your preferred date is a request. Our team will contact you to confirm availability and arrange the next step.'}].map(({q,a}) => <details key={q}><summary>{t(q)}<PlusIcon/></summary><p>{t(a)}</p></details>)}</div></section>
  </main>;
}
