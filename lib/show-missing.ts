import type { FormEvent } from 'react';

/** Brings the first field the browser refused into the middle of the screen, clear of the header and the keyboard. */
export function showMissing(event: FormEvent<HTMLFormElement>): void {
  const form = event.currentTarget;
  requestAnimationFrame(() => form.querySelector(':invalid')?.scrollIntoView({ block: 'center' }));
}
