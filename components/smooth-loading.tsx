'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { keepCopy } from './photo-copies';

const shown = new WeakSet<HTMLImageElement>();
/** Photos that had to travel fade in softly, once. One that was here already just shows, and so does one that drew itself line by line on a slow connection. */
function photoArrived(event: Event) {
  const photo = event.target;
  if (!(photo instanceof HTMLImageElement)) return;
  keepCopy(photo);
  if (shown.has(photo)) return;
  shown.add(photo);
  if (photo.loading !== 'lazy' || photo.dataset.ready || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const trip = performance.getEntriesByName(photo.currentSrc).at(-1) as PerformanceResourceTiming | undefined;
  if (trip && trip.duration > 60 && trip.responseEnd - trip.responseStart < 200) photo.animate([{ opacity: 0 }, {}], { duration: 260, easing: 'ease-out' });
}

/** Long enough on a link to mean it, in milliseconds. */
const REST = 80;
/** Pages fetched ahead from one page, at most. */
const MOST = 24;
const PRIVATE = /^\/(admin|account|pay|api|media|photos)(\/|$)/;

/** Fetches the next page when a mouse or the keyboard rests on its link, so it is usually there by the time they press. A finger gives no such warning: it is already pressing, or only scrolling. */
function useEarlyPages() {
  const router = useRouter(), here = usePathname();
  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
    if (connection?.saveData || connection?.effectiveType?.includes('2g')) return;
    const asked = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined, resting: Element | null = null;
    const fetchPage = (link: HTMLAnchorElement) => {
      const { origin, pathname, search } = new URL(link.href, window.location.href), address = pathname + search;
      if (origin !== window.location.origin || link.target || link.hasAttribute('download') || PRIVATE.test(pathname) || address === window.location.pathname + window.location.search || asked.has(address) || asked.size >= MOST) return;
      asked.add(address);
      router.prefetch(address, { kind: 'full' } as unknown as Parameters<typeof router.prefetch>[1]);
    };
    const linkOf = (event: Event) => (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]') ?? null;
    const wait = (link: HTMLAnchorElement | null) => { clearTimeout(timer); if (link) timer = setTimeout(() => fetchPage(link), REST); };
    const rest = (event: PointerEvent) => {
      const link = event.pointerType === 'mouse' ? linkOf(event) : null;
      if (link === resting) return;
      resting = link;
      wait(link);
    };
    const focus = (event: Event) => { const link = linkOf(event); if (link?.matches(':focus-visible')) wait(link); };
    // A press fetches the page itself, so it is not asked for twice.
    const press = () => clearTimeout(timer);
    document.addEventListener('pointerover', rest, { passive: true });
    document.addEventListener('focusin', focus);
    document.addEventListener('click', press, true);
    return () => { clearTimeout(timer); document.removeEventListener('pointerover', rest); document.removeEventListener('focusin', focus); document.removeEventListener('click', press, true); };
  }, [router, here]);
}

export function SmoothLoading() {
  useEarlyPages();
  useEffect(() => {
    // Photos that arrived before the page woke up are on screen already, so they never fade in later, such as when the window changes size.
    for (const photo of document.images) if (photo.complete && photo.naturalWidth) { shown.add(photo); keepCopy(photo); }
    document.addEventListener('load', photoArrived, true);
    return () => document.removeEventListener('load', photoArrived, true);
  }, []);
  return null;
}
