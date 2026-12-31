import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ArrowIcon } from './icons';
import { SiteImage } from './site-image';

// A panel fills the height of the screen, so on a phone the photo is much wider than the screen itself.
const PANEL_SIZES = '(max-width: 800px) 70vh, max(100vw, 165vh)';

interface PhotoPanelProps {
  image: string; alt: string; title: string; text: string; href: string; action: string;
  /** Keeps the store sign in view on narrow screens. */
  storefront?: boolean;
  /** The part to keep in view on a narrow screen, as a CSS position. */
  focus?: string;
}

export function PhotoPanel({ image, alt, title, text, href, action, storefront, focus }: PhotoPanelProps) {
  return <section className={storefront ? 'photo-panel photo-storefront' : 'photo-panel'} style={focus ? { '--focus': focus } as CSSProperties : undefined}>
    <SiteImage src={image} alt={alt} fill sizes={PANEL_SIZES}/>
    <div className="photo-panel-copy"><h2>{title}</h2><p>{text}</p><Link href={href} className="button button-outline" aria-label={`${action}: ${title}`}>{action} <ArrowIcon/></Link></div>
  </section>;
}
