import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** Presses a button for a tap that landed while the page was still loading: once, however often it was tapped. The button needs data-early, see EARLY_TAP. */
export function useEarlyTap(button: RefObject<HTMLButtonElement | null>) {
  const tapped = useRef(false);
  // From the moment the button works, a tap is not early any more, so none can count twice.
  useLayoutEffect(() => {
    tapped.current = button.current?.dataset.early === 'tapped';
    button.current?.removeAttribute('data-early');
  }, [button]);
  // By then the page has taken in what was typed early, such as the square feet.
  useEffect(() => {
    if (!tapped.current) return;
    tapped.current = false;
    setTimeout(() => button.current?.click());
  }, [button]);
}
