'use client';
import { SiteImage } from '@/components/site-image';
import { useState } from 'react';
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  return <div className="product-gallery"><div className="product-main-image"><SiteImage src={images[active]} alt={`${name}${images.length > 1 ? ` — view ${active + 1}` : ''}`} fill priority sizes="(max-width: 800px) 100vw, 60vw"/></div>{images.length > 1 && <div className="gallery-thumbnails" aria-label={`${name} image gallery`}>{images.map((image, index) => <button key={image} className={active === index ? 'is-active' : ''} aria-label={`View image ${index + 1} of ${name}`} aria-pressed={active === index} onClick={() => setActive(index)}><SiteImage src={image} alt="" fill sizes="90px"/></button>)}</div>}</div>;
}
