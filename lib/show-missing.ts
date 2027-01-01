import type { FormEvent } from 'react';

/** Brings the first field the browser refused into the middle of the screen, clear of the header and the keyboard. */
export function showMissing(event: FormEvent<HTMLFormElement>): void {
  const form = event.currentTarget;
  requestAnimationFrame(() => form.querySelector(':invalid')?.scrollIntoView({ block: 'center' }));
}

/** The same for the first field the server refused, once the reason is under it. */
export function showRefused(form: HTMLFormElement | null): void {
  const field = form?.querySelector<HTMLElement>('[aria-invalid=true]');
  field?.focus({ preventScroll: true });
  field?.scrollIntoView({ block: 'center' });
}
