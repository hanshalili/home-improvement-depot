import type { ReactNode } from 'react';

/** Two icons in one place. The change from one to the other is a short blurred crossfade, so neither seems to jump. */
export function IconSwap({ on, from, to }: { on: boolean; from: ReactNode; to: ReactNode }) {
  return <span className="icon-swap" data-on={on} aria-hidden="true"><span>{from}</span><span>{to}</span></span>;
}
