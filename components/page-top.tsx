'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

/** A row of choices, by its name in `data-stay`, and where it was when one was pressed: from the top of the page, and how far it was slid sideways. */
interface Place { path: string; row: string; top: number; left: number }
const rowOf = (name: string) => document.querySelector<HTMLElement>(`[data-stay="${name}"]`);
const topOf = (row: HTMLElement) => row.getBoundingClientRect().top + window.scrollY;

/**
 * Opens every new page at its top. Going back or forward keeps the place the shopper left, and a link to a part of a page still goes to that part.
 * Another color or series of the same product is a choice, not a new place, so its row stays under the finger that pressed it.
 */
export function PageTop() {
  const path = usePathname();
  const last = useRef(path);
  const wentBack = useRef(false);
  const stay = useRef<Place | null>(null);
  useEffect(() => {
    const back = () => { wentBack.current = true; };
    const chose = () => { wentBack.current = false; };
    const pressed = (event: MouseEvent) => {
      chose();
      const link = (event.target as Element | null)?.closest?.('a'), row = link?.closest<HTMLElement>('[data-stay]');
      if (link) stay.current = row ? { path: link.pathname, row: row.dataset.stay!, top: topOf(row), left: row.scrollLeft } : null;
    };
    window.addEventListener('popstate', back);
    window.addEventListener('click', pressed, true);
    window.addEventListener('keydown', chose, true);
    return () => { window.removeEventListener('popstate', back); window.removeEventListener('click', pressed, true); window.removeEventListener('keydown', chose, true); };
  }, []);
  useLayoutEffect(() => {
    if (last.current === path) return;
    last.current = path;
    const place = stay.current, row = place?.path === path ? rowOf(place.row) : null;
    stay.current = null;
    if (row && !wentBack.current) {
      row.scrollLeft = place!.left;
      // What is above the row can be a line taller for another product.
      window.scrollBy({ top: topOf(row) - place!.top, behavior: 'instant' });
      return;
    }
    if (wentBack.current || window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [path]);
  return null;
}
