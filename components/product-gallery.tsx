'use client';
import { SiteImage } from '@/components/site-image';
import { ChevronIcon } from '@/components/icons';
import { useT } from '@/components/language';
import { useEffect, useRef, useState, ViewTransition } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { rubberBand, swipeStep } from '@/lib/swipe';
import { useCopy } from './photo-copies';
import { sawPhoto, startingPhoto } from './photo-view';
/** `fills` is for a floor, a slab or a room, which reaches the edges of its frame. `size` is the photo's own width and height, when known. */
export interface Photo { src: string; size?: number[]; fills: boolean }
/** Small photos are shown a little over their own size at most, so they stay sharp. */
const MOST = 1.2;
/** The photo box is at most this tall, which also limits how wide the photo inside it can be. */
const BOX_HEIGHT = 560;
const drawnWidth = ([width, height]: number[]) => `${Math.ceil(Math.min(width * MOST, BOX_HEIGHT * width / height))}px`;
/** A photo that is too small to fill the frame without blurring lies in the middle of it, like a sample on a table. */
function coverOf({ size: [width, height] = [0, 0], fills }: Photo) {
  if (!fills) return undefined;
  const least = Math.min(width, height);
  return least >= 480 ? 'always' : least >= 300 ? 'phone' : 'never';
}
/** The photo in the size it is drawn. A smaller copy from the page before stands in until it has arrived. */
function Shown({ photo, alt }: { photo: Photo; alt: string }) {
  const { src, size } = photo, cover = coverOf(photo);
  const copy = useCopy(src);
  const [here, setHere] = useState(false);
  const style = !size ? undefined : cover ? { '--w': size[0], '--h': size[1] } as CSSProperties : { maxWidth: size[0] * MOST, maxHeight: size[1] * MOST };
  return <span className="product-photo" data-cover={cover} style={style}>{copy && !here && <SiteImage src={copy} alt="" fill sizes="1px"/>}<SiteImage src={src} alt={alt} fill priority sizes={size && cover !== 'always' ? drawnWidth(size) : '(max-width: 800px) calc(100vw - 48px), 45vw'} onReady={() => setHere(true)}/></span>;
}
export function ProductGallery({ slug, photos, name, drawing }: { slug: string; photos: Photo[]; name: string; drawing?: ReactNode }) {
  const t = useT();
  const views = drawing ? [null, ...photos] : photos;
  const [active, setActive] = useState(() => startingPhoto(views.length));
  useEffect(() => sawPhoto(active), [active]);
  // The side a swiped-in photo comes from. The arrows are pressed again and again, so they change the photo at once.
  const [from, setFrom] = useState(0);
  const slide = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; at: number } | null>(null);
  const show = (index: number, side = 0) => { setFrom(side); setActive(index); };
  const step = (change: number) => show((active + change + views.length) % views.length);
  const photo = views[active];
  // One photo of a whole scene is shown whole, so its frame takes the photo's own shape.
  const [only] = views, scene = views.length === 1 && only && coverOf(only) === 'always' && only.size![0] > only.size![1] ? { aspectRatio: `${only.size![0]} / ${only.size![1]}` } : undefined;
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
  return <div className="product-gallery"><ViewTransition name={`photo-${slug}`} share="grow" default="none"><div className="product-main-image" style={scene} data-swipe={views.length > 1} {...swipe}><div ref={slide} key={from ? active : 'still'} className="product-slide" data-from={from || undefined}>{photo ? <Shown photo={photo} alt={views.length > 1 ? t('{name} — view {number}', { name, number: active + 1 }) : name}/> : drawing}</div>{views.length > 1 && <><button type="button" className="gallery-step gallery-previous" aria-label={t('Previous image')} onClick={() => step(-1)}><ChevronIcon/></button><button type="button" className="gallery-step gallery-next" aria-label={t('Next image')} onClick={() => step(1)}><ChevronIcon/></button></>}</div></ViewTransition>{views.length > 1 && <div className="gallery-thumbnails" data-pair={views.length === 2} role="group" aria-label={t('{name} image gallery', { name })}>{views.map((view, index) => <button key={view?.src ?? 'drawing'} type="button" data-fill={view?.fills} className={active === index ? 'is-active' : ''} aria-label={t('View image {number} of {name}', { number: index + 1, name })} aria-pressed={active === index} onClick={() => show(index)}>{view ? <SiteImage src={view.src} alt="" fill sizes="90px"/> : drawing}</button>)}</div>}</div>;
}
