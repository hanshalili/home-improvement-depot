'use client';
import { SiteImage } from '@/components/site-image';
import { ChevronIcon } from '@/components/icons';
import { useState } from 'react';
import type { ReactNode } from 'react';
export function ProductGallery({ images, name, drawing }: { images: string[]; name: string; drawing?: ReactNode }) {
  const [active, setActive] = useState(0);
  const views = drawing ? [null, ...images] : images;
  const step = (change: number) => setActive((active + change + views.length) % views.length);
  const image = views[active];
  return <div className="product-gallery"><div className="product-main-image">{image ? <SiteImage src={image} alt={`${name}${views.length > 1 ? ` — view ${active + 1}` : ''}`} fill priority sizes="(max-width: 800px) 100vw, 60vw"/> : drawing}{views.length > 1 && <><button type="button" className="gallery-step gallery-previous" aria-label="Previous image" onClick={() => step(-1)}><ChevronIcon/></button><button type="button" className="gallery-step gallery-next" aria-label="Next image" onClick={() => step(1)}><ChevronIcon/></button></>}</div>{views.length > 1 && <div className="gallery-thumbnails" role="group" aria-label={`${name} image gallery`}>{views.map((view, index) => <button key={view || 'drawing'} type="button" className={active === index ? 'is-active' : ''} aria-label={`View image ${index + 1} of ${name}`} aria-pressed={active === index} onClick={() => setActive(index)}>{view ? <SiteImage src={view} alt="" fill sizes="90px"/> : drawing}</button>)}</div>}</div>;
}
