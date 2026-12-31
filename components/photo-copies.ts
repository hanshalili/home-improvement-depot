import { useSyncExternalStore } from 'react';

/** The largest copy of each photo this browser already has, by the photo's name. */
const copies = new Map<string, { address: string; width: number }>();
export function keepCopy({ currentSrc, naturalWidth }: HTMLImageElement) {
  const name = /\/media\/w\/\d+\/(.+)\.webp$/.exec(currentSrc)?.[1];
  if (name && naturalWidth > (copies.get(name)?.width ?? 0)) copies.set(name, { address: currentSrc, width: naturalWidth });
}
const never = () => () => {};
/** A copy to show while a larger one is on its way, so a photo that grows into its page sharpens instead of starting over. Nothing on a first visit. */
export const useCopy = (src: string) => useSyncExternalStore(never, () => copies.get(encodeURIComponent(src.slice('/media/'.length)))?.address, () => undefined);
