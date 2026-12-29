'use client';
import { squareFeetOf } from '@/lib/shop';
import { useT } from './language';

/** Says how much floor a number of boxes covers. Nothing for a product that is not sold by the box. */
export function BoxNote({ boxes, box, className }: { boxes: number; box?: number; className?: string }) {
  const t = useT();
  if (!box) return null;
  const area = squareFeetOf(boxes, box);
  return <p className={className}>{boxes === 1 ? t('1 box covers {area} sq ft', { area }) : t('{count} boxes cover {area} sq ft', { count: boxes, area })}</p>;
}
