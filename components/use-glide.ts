import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** When a row leaves or comes back, the rows under it glide to their new places. Rows are told apart by `data-row`. */
export function useGlide(list: RefObject<HTMLElement | null>) {
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = new Map<string, number>(), rows = [...list.current?.children ?? []] as HTMLElement[];
    for (const row of rows) if (row.dataset.row) now.set(row.dataset.row, row.offsetTop);
    const before = places.current;
    places.current = now;
    const changed = before.size > 0 && (before.size !== now.size || [...before.keys()].some((id) => !now.has(id)));
    if (!changed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const row of rows) {
      const from = before.get(row.dataset.row ?? ''), to = now.get(row.dataset.row ?? '');
      if (from === undefined || to === undefined) row.animate([{ opacity: 0 }, {}], { duration: 220, easing: 'ease-out' });
      else if (from !== to) row.animate([{ transform: `translateY(${from - to}px)` }, {}], { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' });
    }
  });
}
