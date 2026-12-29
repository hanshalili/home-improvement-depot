import Link from 'next/link';
import { ArrowIcon } from '@/components/icons';
export const metadata = { title: 'Page not found' };
export default function NotFound() { return <main id="main-content" className="page-main"><section className="section not-found"><p className="eyebrow">A DIFFERENT DIRECTION</p><h1>This space is<br/><em>still a possibility.</em></h1><p>The page may have moved, or this product may no longer be available. Explore the current collections or ask our showroom team for help.</p><div className="button-row"><Link href="/products" className="button button-primary">Explore the collections <ArrowIcon/></Link><Link href="/contact" className="text-link">Talk to us <ArrowIcon/></Link></div></section></main>; }
