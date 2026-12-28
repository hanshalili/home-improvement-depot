import Link from 'next/link';
import { PhotoPanel } from '@/components/photo-panel';
import { ArrowIcon, PlusIcon } from '@/components/icons';
import { getCatalog } from '@/lib/catalog';

export default function HomePage() {
  const { products } = getCatalog();
  const count = (category: string) => products.filter((product) => product.category === category).length;
  return <main id="main-content">
    <PhotoPanel first image="/media/hero-showroom.jpg" alt="Oak cabinets and a marble island in the Home Improvement Depot showroom" title="A space to call your own." text="Cabinets, surfaces, and the finishing touches, in El Centro." href="/products" action="Shop all products"/>
    <PhotoPanel image="/media/11062b_4920e086cc254c89a6a43abcaf2d2b80~mv2.jpg" alt="Kitchen with walnut cabinets and a long marble island" title="Cabinets" text={`${count('cabinets')} finishes, from classic Shaker to modern.`} href="/collections/cabinets" action="Shop cabinets"/>
    <div className="photo-pair">
      <PhotoPanel half image="/media/11062b_c5df93b9c1c04fdfbffa3686ae8c86ef~mv2.jpg" alt="White marble countertop and backsplash" title="Countertops" text={`${count('countertops')} stone patterns.`} href="/collections/countertops" action="Shop countertops"/>
      <PhotoPanel half image="/media/nsplsh_36315466794e4972576d49~mv2.jpg" alt="Warm wood-look floor running through a hallway" title="Flooring" text={`${count('flooring')} luxury vinyl planks.`} href="/collections/flooring" action="Shop flooring"/>
    </div>
    <PhotoPanel image="/media/nsplsh_c49a39daaa2d43a0ab0f7d9c62bb7340~mv2.jpg" alt="Covered patio with seating and string lights at dusk" title="Outdoor living" text="Seating, shade, and gazebos." href="/collections/outdoor-living" action="Shop outdoor living"/>
    <div className="photo-pair">
      <PhotoPanel half image="/media/nsplsh_7204bf4958dd4a7ebbfcd8c85a87d58c~mv2.jpg" alt="White cabinets with long black handles" title="Handles &amp; hardware" text={`${count('hardware')} handles to finish the look.`} href="/collections/hardware" action="Shop hardware"/>
      <PhotoPanel half image="/media/nsplsh_6bdb470c4ad84045b7c1b6bcbec4fa39~mv2.jpg" alt="Dark tiled bathroom with a vessel basin" title="Fixtures" text={`${count('fixtures')} sinks, basins, and faucets.`} href="/collections/fixtures" action="Shop fixtures"/>
    </div>
    <PhotoPanel image="/media/nsplsh_3b50ccdbc8c746e39d6c85579317ece7~mv2.jpg" alt="Kitchen with dark cabinets and a wood floor" title="Free kitchen and bath design" text="Bring your ideas. We help you plan the layout, materials, and finishes." href="/design-services" action="See how it works"/>
    <PhotoPanel image="/media/37bc82_0d9eeed01513448ca9e1154834772beb~mv2.jpg" alt="The Home Improvement Depot store in El Centro" title="Come see it in person" text="3751 S Dogwood Rd, El Centro, California." href="/contact" action="Plan your visit"/>
    <section className="section faq-section"><div><h2>Before you begin.</h2><Link href="/contact" className="text-link">Talk to our team <ArrowIcon/></Link></div><div className="faq-list">{[{q:'Do you offer free design services?',a:'Yes. Our team offers free kitchen and bathroom design guidance. Visit the showroom or request a design appointment to talk through layouts, materials, and finishes.'},{q:'Where is the showroom?',a:'Find us at 3751 S Dogwood Rd, El Centro, CA 92243. We serve customers throughout the Imperial Valley. Call (760) 688-4868 before your visit for current opening hours.'},{q:'How do I get a price for my project?',a:'Browse our collections and add products to your selection. Send a quote request with your project details, and our team can help with pricing, dimensions, finishes, and availability.'},{q:'Is a design appointment confirmed immediately?',a:'Your preferred date is a request. Our team will contact you to confirm availability and arrange the next step.'}].map(({q,a}) => <details key={q}><summary>{q}<PlusIcon/></summary><p>{a}</p></details>)}</div></section>
  </main>;
}
