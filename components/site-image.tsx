import type { CSSProperties } from 'react';
import { preload } from 'react-dom';
import widths from '@/data/image-widths.json';

const LARGEST = widths[widths.length - 1];
function resized(src: string, width: number): string {
  return `/media/w/${width}/${encodeURIComponent(src.slice('/media/'.length))}.webp`;
}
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
}

/** Serves the resized copies made by scripts/build-images.mjs, identically on Node and Cloudflare. */
export function SiteImage({ src, alt, sizes, fill, width, height, priority, className }: SiteImageProps) {
  const local = src.startsWith('/media/');
  const srcSet = local ? widths.map((value) => `${resized(src, value)} ${value}w`).join(', ') : undefined;
  const fallback = local ? resized(src, Math.min(960, LARGEST)) : src;
  if (priority) preload(fallback, { as: 'image', imageSrcSet: srcSet, imageSizes: sizes, fetchPriority: 'high' });
  // eslint-disable-next-line @next/next/no-img-element -- next/image cannot resize on the free Cloudflare plan.
  return <img src={fallback} srcSet={srcSet} sizes={sizes} alt={alt} width={fill ? undefined : width} height={fill ? undefined : height} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" className={className} style={fill ? FILL : undefined}/>;
}
