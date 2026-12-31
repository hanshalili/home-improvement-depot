'use client';
import { SiteImage } from '@/components/site-image';
import { ChevronIcon } from '@/components/icons';
import { useRef, useState, ViewTransition } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { rubberBand, swipeStep } from '@/lib/swipe';
export type PhotoSizes = Record<string, number[]>;
/** Small photos are shown a little over their own size at most, so they stay sharp. */
const MOST = 1.2;
/** The photo box is at most this tall, which also limits how wide the photo inside it can be. */
const BOX_HEIGHT = 560;
const drawnWidth = ([width, height]: number[]) => `${Math.ceil(Math.min(width * MOST, BOX_HEIGHT * width / height))}px`;
export function ProductGallery({ slug, images, name, drawing, sizes = {} }: { slug: string; images: string[]; name: string; drawing?: ReactNode; sizes?: PhotoSizes }) {
  const [active, setActive] = useState(0);
  // The side a swiped-in photo comes from. The arrows are pressed again and again, so they change the photo at once.
  const [from, setFrom] = useState(0);
  const slide = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; at: number } | null>(null);
  const views = drawing ? [null, ...images] : images;
  const show = (index: number, side = 0) => { setFrom(side); setActive(index); };
  const step = (change: number) => show((active + change + views.length) % views.length);
  const image = views[active];
  function move(event: PointerEvent) {
    if (!drag.current) return;
    const distance = event.clientX - drag.current.x, next = active + (distance < 0 ? 1 : -1);
    const atEnd = next < 0 || next >= views.length;
    slide.current!.style.transform = `translateX(${atEnd ? rubberBand(distance, event.currentTarget.clientWidth) : distance}px)`;
  }
  function drop(event: PointerEvent, cancelled = false) {
    if (!drag.current) return;
    const distance = event.clientX - drag.current.x, change = cancelled ? 0 : swipeStep(distance, event.timeStamp - drag.current.at, active, views.length);
    drag.current = null;
    slide.current!.style.transition = '';
    slide.current!.style.transform = '';
    if (change) show(active + change, change);
  }
  const swipe = views.length > 1 ? {
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || !event.isPrimary || (event.target as Element).closest('button')) return;
      drag.current = { x: event.clientX, at: event.timeStamp };
      slide.current!.style.transition = 'none';
    },
    onPointerMove: move, onPointerUp: (event: PointerEvent) => drop(event), onPointerCancel: (event: PointerEvent) => drop(event, true),
  } : {};
  return <div className="product-gallery"><ViewTransition name={`photo-${slug}`} share="grow" default="none"><div className="product-main-image" data-swipe={views.length > 1} {...swipe}><div ref={slide} key={from ? active : 'still'} className="product-slide" data-from={from || undefined}>{image ? <span className="product-photo" style={sizes[image] && { maxWidth: sizes[image][0] * MOST, maxHeight: sizes[image][1] * MOST }}><SiteImage src={image} alt={`${name}${views.length > 1 ? ` — view ${active + 1}` : ''}`} fill priority sizes={sizes[image] ? drawnWidth(sizes[image]) : '(max-width: 800px) 100vw, 60vw'}/></span> : drawing}</div>{views.length > 1 && <><button type="button" className="gallery-step gallery-previous" aria-label="Previous image" onClick={() => step(-1)}><ChevronIcon/></button><button type="button" className="gallery-step gallery-next" aria-label="Next image" onClick={() => step(1)}><ChevronIcon/></button></>}</div></ViewTransition>{views.length > 1 && <div className="gallery-thumbnails" role="group" aria-label={`${name} image gallery`}>{views.map((view, index) => <button key={view || 'drawing'} type="button" className={active === index ? 'is-active' : ''} aria-label={`View image ${index + 1} of ${name}`} aria-pressed={active === index} onClick={() => show(index)}>{view ? <SiteImage src={view} alt="" fill sizes="90px"/> : drawing}</button>)}</div>}</div>;
}
