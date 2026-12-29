import Link from 'next/link';
import { PhotoPanel } from '@/components/photo-panel';
import { ArrowIcon, PlusIcon } from '@/components/icons';
import { SiteImage } from '@/components/site-image';
import { getCatalog } from '@/lib/catalog';

export default function HomePage() {
  const { categories } = getCatalog();
  return <main id="main-content">
    <section className="home-hero">
      <SiteImage src="/media/hero-showroom.jpg" alt="Oak cabinets and a marble island in the Home Improvement Depot showroom" fill priority sizes="(max-width: 800px) 70vh, max(100vw, 165vh)"/>
      <p className="eyebrow hero-location">El Centro, California</p>
      <h1>A space to<br/>call <em>your own.</em></h1>
      <div className="hero-bottom"><div><p>Cabinets, surfaces, and the finishing touches. Bring your next chapter home.</p><Link href="/products" className="button button-primary">Explore the collections <ArrowIcon/></Link></div><p className="hero-caption">Your home. Your vision.<br/>Our starting point.</p></div>
      <a href="#collections" className="hero-scroll">Scroll to discover <ArrowIcon/></a>
    </section>
    <section className="section collections-section" aria-labelledby="collections">
      <div className="section-heading"><div><p className="eyebrow">Materials for living</p><h2 id="collections">Every room.<br/>A new possibility.</h2></div><div className="section-heading-aside"><p>From the first idea to the finishing touch. Find the pieces that feel like you.</p><Link href="/products" className="text-link">View all collections <ArrowIcon/></Link></div></div>
      <div className="collection-grid">{categories.map(({ slug, name, image }, index) => <Link key={slug} href={`/collections/${slug}`} className="collection-card">
      <SiteImage src={image} alt="" fill sizes="(max-width: 550px) 420px, (max-width: 1700px) 660px, 780px"/><span className="collection-number" aria-hidden="true">0{index + 1}</span><h3>{name}</h3><span className="collection-arrow"><ArrowIcon/></span>
    </Link>)}</div></section>
    <PhotoPanel image="/media/nsplsh_3b50ccdbc8c746e39d6c85579317ece7~mv2.jpg" alt="Kitchen with dark cabinets and a wood floor" title="Free kitchen and bath design" text="Bring your ideas. We help you plan the layout, materials, and finishes." href="/design-services" action="See how it works"/>
    <PhotoPanel image="/media/37bc82_0d9eeed01513448ca9e1154834772beb~mv2.jpg" alt="The Home Improvement Depot store in El Centro" title="Come see it in person" text="3751 S Dogwood Rd, El Centro, California." href="/contact" action="Plan your visit" storefront/>
    <section className="section faq-section"><div><h2>Before you begin.</h2><Link href="/contact" className="text-link">Talk to our team <ArrowIcon/></Link></div><div className="faq-list">{[{q:'Do you offer free design services?',a:'Yes. Our team offers free kitchen and bathroom design guidance. Visit the showroom or request a design appointment to talk through layouts, materials, and finishes.'},{q:'Where is the showroom?',a:'Find us at 3751 S Dogwood Rd, El Centro, CA 92243. We serve customers throughout the Imperial Valley. Call (760) 688-4868 before your visit for current opening hours.'},{q:'How do I get a price for my project?',a:'Browse our collections, add the products you like, and send a quote request. Our team can help with pricing, dimensions, finishes, and availability.'},{q:'Is a design appointment confirmed immediately?',a:'Your preferred date is a request. Our team will contact you to confirm availability and arrange the next step.'}].map(({q,a}) => <details key={q}><summary>{q}<PlusIcon/></summary><p>{a}</p></details>)}</div></section>
  </main>;
}
