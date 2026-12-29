import { useEffect } from 'react';
import type { RefObject } from 'react';

/**
 * A tap or typed size that lands while the page is still loading changes the input on screen, but React never hears
 * about it. Once React is running, this finds those inputs and repeats the choice so it counts.
 */
export function useEarlyChoices(area: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let stopped = false;
    const early = [...area.current?.querySelectorAll('input') ?? []].flatMap((input) => {
      const picks = input.type === 'radio' || input.type === 'checkbox';
      return (picks ? input.checked && !input.defaultChecked : input.value !== input.defaultValue) ? [{ input, picks, value: input.value }] : [];
    });
    void (async () => {
      for (const { input, picks, value } of early) {
        if (stopped) return;
        if (picks) {
          input.checked = false;
          input.click();
        } else {
          input.value = input.defaultValue;
          // The browser's own setter, because React skips changes made through the input's.
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        // Lets the page take in one choice before the next.
        await new Promise((resolve) => setTimeout(resolve));
      }
    })();
    return () => { stopped = true; };
  }, [area]);
}
