import Link from 'next/link';
import { ArrowIcon } from './icons';
import { SiteImage } from './site-image';

// A panel fills the height of the screen, so on a phone the photo is much wider than the screen itself.
const PANEL_SIZES = '(max-width: 800px) 70vh, max(100vw, 165vh)';

interface PhotoPanelProps {
  image: string; alt: string; title: string; text: string; href: string; action: string;
  /** The first panel on the page carries its main heading and loads first. */
  first?: boolean;
}

export function PhotoPanel({ image, alt, title, text, href, action, first }: PhotoPanelProps) {
  const Heading = first ? 'h1' : 'h2';
  return <section className="photo-panel">
    <SiteImage src={image} alt={alt} fill priority={first} sizes={PANEL_SIZES}/>
    <div className="photo-panel-copy"><Heading>{title}</Heading><p>{text}</p><Link href={href} className={`button ${first ? 'button-primary' : 'button-outline'}`} aria-label={`${action}: ${title}`}>{action} <ArrowIcon/></Link></div>
  </section>;
}
