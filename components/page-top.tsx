'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

/** Opens every new page at its top. Going back or forward keeps the place the shopper left, and a link to a part of a page still goes to that part. */
export function PageTop() {
  const path = usePathname();
  const last = useRef(path);
  const wentBack = useRef(false);
  useEffect(() => {
    const back = () => { wentBack.current = true; };
    const chose = () => { wentBack.current = false; };
    window.addEventListener('popstate', back);
    window.addEventListener('click', chose, true);
    window.addEventListener('keydown', chose, true);
    return () => { window.removeEventListener('popstate', back); window.removeEventListener('click', chose, true); window.removeEventListener('keydown', chose, true); };
  }, []);
  useLayoutEffect(() => {
    if (last.current === path) return;
    last.current = path;
    if (wentBack.current || window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [path]);
  return null;
}
