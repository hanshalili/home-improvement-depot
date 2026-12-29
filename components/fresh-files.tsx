'use client';
import { useEffect } from 'react';

const KEY = 'hid-fresh-files';
/**
 * While a new version is being published, a page that was already open can ask for a file that is gone.
 * The page then loads itself again, once, and gets the new files.
 */
export function FreshFiles() {
  useEffect(() => {
    const again = () => {
      try {
        if (Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 60_000) return;
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch { return; }
      location.reload();
    };
    const missing = (event: Event) => {
      const from = event.target;
      const address = from instanceof HTMLScriptElement ? from.src : from instanceof HTMLLinkElement ? from.href : '';
      if (address.includes('/_next/static/')) again();
    };
    const refused = (event: PromiseRejectionEvent) => { if (/dynamically imported module|Loading chunk|ChunkLoadError/i.test(String(event.reason?.message ?? event.reason))) again(); };
    window.addEventListener('error', missing, true);
    window.addEventListener('unhandledrejection', refused);
    return () => { window.removeEventListener('error', missing, true); window.removeEventListener('unhandledrejection', refused); };
  }, []);
  return null;
}
