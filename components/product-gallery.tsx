'use client';
import { SiteImage } from '@/components/site-image';
import { ChevronIcon } from '@/components/icons';
import { useState } from 'react';
import type { ReactNode } from 'react';
export type PhotoSizes = Record<string, number[]>;
/** Small photos are shown a little over their own size at most, so they stay sharp. */
const MOST = 1.2;
/** The photo box is at most this tall, which also limits how wide the photo inside it can be. */
const BOX_HEIGHT = 560;
const drawnWidth = ([width, height]: number[]) => `${Math.ceil(Math.min(width * MOST, BOX_HEIGHT * width / height))}px`;
export function ProductGallery({ images, name, drawing, sizes = {} }: { images: string[]; name: string; drawing?: ReactNode; sizes?: PhotoSizes }) {
  const [active, setActive] = useState(0);
  const views = drawing ? [null, ...images] : images;
  const step = (change: number) => setActive((active + change + views.length) % views.length);
  const image = views[active];
  return <div className="product-gallery"><div className="product-main-image">{image ? <span className="product-photo" style={sizes[image] && { maxWidth: sizes[image][0] * MOST, maxHeight: sizes[image][1] * MOST }}><SiteImage src={image} alt={`${name}${views.length > 1 ? ` — view ${active + 1}` : ''}`} fill priority sizes={sizes[image] ? drawnWidth(sizes[image]) : '(max-width: 800px) 100vw, 60vw'}/></span> : drawing}{views.length > 1 && <><button type="button" className="gallery-step gallery-previous" aria-label="Previous image" onClick={() => step(-1)}><ChevronIcon/></button><button type="button" className="gallery-step gallery-next" aria-label="Next image" onClick={() => step(1)}><ChevronIcon/></button></>}</div>{views.length > 1 && <div className="gallery-thumbnails" role="group" aria-label={`${name} image gallery`}>{views.map((view, index) => <button key={view || 'drawing'} type="button" className={active === index ? 'is-active' : ''} aria-label={`View image ${index + 1} of ${name}`} aria-pressed={active === index} onClick={() => setActive(index)}>{view ? <SiteImage src={view} alt="" fill sizes="90px"/> : drawing}</button>)}</div>}</div>;
}
