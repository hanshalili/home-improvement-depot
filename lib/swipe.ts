/** Past the last photo the picture follows the finger less and less, and never leaves its box. This is the resistance iPhone scrolling uses. */
export function rubberBand(distance: number, size: number): number {
  return Math.sign(distance) * (1 - 1 / (Math.abs(distance) * .55 / size + 1)) * size;
}
/** Which way a swipe goes: 1 for the next photo, -1 for the one before, 0 to stay. A long pull or a quick flick counts, but not past either end. */
export function swipeStep(distance: number, milliseconds: number, at: number, count: number): -1 | 0 | 1 {
  const far = Math.abs(distance) > 60, quick = Math.abs(distance) > 16 && Math.abs(distance) / Math.max(milliseconds, 1) > .3;
  const change = distance < 0 ? 1 : -1;
  return (far || quick) && at + change >= 0 && at + change < count ? change : 0;
}
