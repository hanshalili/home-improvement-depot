import Link from 'next/link';
import { ArrowIcon } from './icons';
import { SiteImage } from './site-image';

interface PhotoPanelProps {
  image: string; alt: string; title: string; text: string; href: string; action: string;
  /** The first panel on the page carries its main heading and loads first. */
  first?: boolean;
  half?: boolean;
}

export function PhotoPanel({ image, alt, title, text, href, action, first, half }: PhotoPanelProps) {
  const Heading = first ? 'h1' : 'h2';
  return <section className="photo-panel">
    <SiteImage src={image} alt={alt} fill priority={first} sizes={half ? '(max-width: 700px) 100vw, 50vw' : '100vw'}/>
    <div className="photo-panel-copy"><Heading>{title}</Heading><p>{text}</p><Link href={href} className={`button ${first ? 'button-primary' : 'button-outline'}`} aria-label={`${action}: ${title}`}>{action} <ArrowIcon/></Link></div>
  </section>;
}
