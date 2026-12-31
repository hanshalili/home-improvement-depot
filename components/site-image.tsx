import type { CSSProperties } from 'react';
import { preload } from 'react-dom';
import widths from '@/data/image-widths.json';

const LARGEST = widths[widths.length - 1];
function resized(src: string, width: number): string {
  return `/media/w/${width}/${encodeURIComponent(src.slice('/media/'.length))}.webp`;
}
/** The address of a photo, and of its smaller copies for smaller screens. */
export function photoSources(src: string): { src: string; srcSet?: string } {
  return src.startsWith('/media/') && !src.startsWith('/media/w/') ? { src: resized(src, Math.min(960, LARGEST)), srcSet: widths.map((value) => `${resized(src, value)} ${value}w`).join(', ') } : { src };
}
/** A narrow strip of a floor, made by the same script. Photos added in the dashboard have none and show as they are. */
export const stripOf = (src: string): string => src.startsWith('/media/') ? `/media/w/strip/${encodeURIComponent(src.slice('/media/'.length))}.webp` : src;
const FILL: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

interface SiteImageProps {
  src: string;
  alt: string;
  sizes: string;
  fill?: boolean;
  width?: number;
  height?: number;
  priority?: boolean;
  className?: string;
  /** For a photo that stays hidden until it has arrived. It is fetched at once: browsers put off photos they cannot see. */
  ready?: boolean;
  onReady?: () => void;
}

/** Serves the resized copies made by scripts/build-images.mjs, identically on Node and Cloudflare. */
export function SiteImage({ src, alt, sizes, fill, width, height, priority, className, ready, onReady }: SiteImageProps) {
  const { src: fallback, srcSet } = photoSources(src);
  if (priority) preload(fallback, { as: 'image', imageSrcSet: srcSet, imageSizes: sizes, fetchPriority: 'high' });
  // eslint-disable-next-line @next/next/no-img-element -- next/image cannot resize on the free Cloudflare plan.
  return <img src={fallback} srcSet={srcSet} sizes={sizes} alt={alt} width={fill ? undefined : width} height={fill ? undefined : height} loading={priority || ready !== undefined ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" className={className} data-ready={ready} onLoad={onReady && ((event) => { event.currentTarget.decode().then(onReady, onReady); })} style={fill ? FILL : undefined}/>;
}
