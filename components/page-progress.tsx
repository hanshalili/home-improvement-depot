'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Quick pages show nothing. */
const WAIT = 120;
const GIVE_UP = 10_000;

/** A thin line at the top while the next page is on its way, so a tap is always answered well within 400 milliseconds. */
export function PageProgress() {
  const here = `${usePathname()}?${useSearchParams()}`;
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, end: ReturnType<typeof setTimeout>;
    const start = (target: URL) => {
      if (target.origin !== window.location.origin || target.pathname + target.search === window.location.pathname + window.location.search) return;
      clearTimeout(timer); clearTimeout(end);
      timer = setTimeout(() => setFrom(here), WAIT);
      end = setTimeout(() => setFrom(null), GIVE_UP);
    };
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a');
      if (!link?.href || link.target || link.hasAttribute('download') || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      start(new URL(link.href));
    };
    const search = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      const words = form.getAttribute('role') === 'search' && String(new FormData(form).get('q') ?? '').trim();
      if (words) start(new URL(`/search?${new URLSearchParams({ q: words })}`, window.location.href));
    };
    document.addEventListener('click', click, true);
    document.addEventListener('submit', search, true);
    return () => { setFrom(null); clearTimeout(timer); clearTimeout(end); document.removeEventListener('click', click, true); document.removeEventListener('submit', search, true); };
  }, [here]);
  // The address changes when the new page is on screen, which ends the wait.
  return from === here ? <div className="page-progress" aria-hidden="true"/> : null;
}
