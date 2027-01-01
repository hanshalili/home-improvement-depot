'use client';
import { useEffect } from 'react';
import type { RefObject } from 'react';

const KEY = 'hid-form-';
/** What was typed in a form earlier in this tab. */
export function readKept(name: string): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem(KEY + name) || '{}'); } catch { return {}; }
}
/** Adds to what is kept. A value left undefined is taken out. */
export function keep(name: string, values: Record<string, string | undefined>): void {
  try { sessionStorage.setItem(KEY + name, JSON.stringify({ ...readKept(name), ...values })); } catch { /* Private browsing: the form just is not kept. */ }
}
/** Once a form is sent, the next one starts empty. Without a name, every form is forgotten, as when someone signs out. */
export function forgetForm(name = ''): void {
  try { for (const key of Object.keys(sessionStorage)) if (name ? key === KEY + name : key.startsWith(KEY)) sessionStorage.removeItem(key); } catch { /* Nothing was kept. */ }
}

type Box = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** Agreeing is asked again every time, files cannot be put back, and the hidden box is for robots. */
const boxesOf = (form: HTMLFormElement) => [...form.querySelectorAll<Box>('input:not([type=checkbox],[type=radio],[type=file],[name=website]),textarea,select')];
/** Not what the page itself put there. */
const isTyped = (box: Box) => box instanceof HTMLSelectElement ? !box.selectedOptions[0]?.defaultSelected : box.value !== box.defaultValue;

/** Keeps what is typed in a form until it is sent, and puts it back when the form is opened again or a box such as the delivery address returns. */
export function useKeptForm(form: RefObject<HTMLFormElement | null>, name: string): void {
  useEffect(() => {
    const own = form.current;
    if (!own) return;
    const kept = readKept(name);
    for (const box of boxesOf(own)) {
      if (isTyped(box) || !(box.name in kept) || box.value === kept[box.name]) continue;
      box.value = kept[box.name];
      // So the page takes it like something that was just typed or chosen.
      for (const type of ['input', 'change']) box.dispatchEvent(new Event(type, { bubbles: true }));
    }
    const save = () => keep(name, Object.fromEntries(boxesOf(own).map((box) => [box.name, isTyped(box) ? box.value : undefined])));
    own.addEventListener('input', save);
    return () => own.removeEventListener('input', save);
  });
}
