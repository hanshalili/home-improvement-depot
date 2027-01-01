import type { FormEvent } from 'react';
import type { Translate } from './i18n';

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

/** What to say beside a box that is empty or wrong. Nothing when the page already has its own sentence there. */
export function boxNote({ validity, type, minLength }: HTMLInputElement, t: Translate): string {
  if (validity.customError) return '';
  if (validity.valueMissing) return type === 'checkbox' ? t('Please check this box if you want to proceed.') : type === 'select-one' ? t('Please select an item in the list.') : t('Please fill out this field.');
  if (validity.tooShort) return t('Please use at least {min} characters.', { min: minLength });
  if (type === 'email' && validity.typeMismatch) return t('Enter a valid email address.');
  if (type === 'date' && !validity.valid) return validity.badInput ? t('Choose a valid date.') : t('Choose a future date within the next year.');
  return '';
}
