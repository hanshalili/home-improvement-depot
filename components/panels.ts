const LEAVE = 220;
const leaving = new WeakMap<HTMLDialogElement, ReturnType<typeof setTimeout>>();

/** Opens a panel over the page. The page keeps its width while its scrollbar is away, so nothing behind it moves. */
export function slideIn(dialog: HTMLDialogElement) {
  const root = document.documentElement;
  clearTimeout(leaving.get(dialog));
  delete dialog.dataset.leaving;
  if (!root.classList.contains('cart-open')) root.style.setProperty('--scrollbar', `${window.innerWidth - root.clientWidth}px`);
  root.classList.add('cart-open');
  if (!dialog.open) dialog.showModal();
  // The panel itself takes focus, so no button looks picked. Tab goes on to the first one.
  dialog.focus({ preventScroll: true });
}

/** Lets a panel slide away before the browser takes it down. `letGo` belongs in its close event. */
export function slideAway(dialog: HTMLDialogElement | null) {
  if (!dialog?.open || dialog.dataset.leaving) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); return; }
  dialog.dataset.leaving = 'true';
  leaving.set(dialog, setTimeout(() => { delete dialog.dataset.leaving; dialog.close(); }, LEAVE));
}

/** How far something may still be pulled past its edge: less and less. */
const resisted = (pull: number, size: number) => pull * size * .55 / (size + .55 * pull);

/** A finger can pull a sheet down by its top edge. A quick flick or a third of the way closes it; anything less springs back. Returns a way to stop listening. */
export function pullable(sheet: HTMLElement, grip: HTMLElement, close: () => void) {
  let from: number | null = null, at = 0, time = 0, speed = 0;
  const start = (event: PointerEvent) => {
    if (!event.isPrimary || event.button || (event.target as Element).closest('button')) return;
    from = at = event.clientY; time = event.timeStamp; speed = 0;
    grip.setPointerCapture(event.pointerId);
    sheet.style.transition = 'none';
  };
  const move = (event: PointerEvent) => {
    if (from === null) return;
    speed = (event.clientY - at) / Math.max(1, event.timeStamp - time);
    at = event.clientY; time = event.timeStamp;
    const pull = at - from;
    sheet.style.transform = `translateY(${pull > 0 ? pull : -resisted(-pull, sheet.offsetHeight)}px)`;
  };
  const end = (event: PointerEvent) => {
    if (from === null) return;
    const far = at - from > sheet.offsetHeight / 3;
    from = null;
    sheet.style.transition = sheet.style.transform = '';
    if (event.type === 'pointerup' && (far || speed > .5)) close();
  };
  grip.addEventListener('pointerdown', start);
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  return () => { grip.removeEventListener('pointerdown', start); grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end); };
}

export const letGo = () => document.documentElement.classList.remove('cart-open');
