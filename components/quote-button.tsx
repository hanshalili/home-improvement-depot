'use client';
import type { Product } from '@/lib/types';
import { useQuote } from './quote-provider';
import { CheckIcon, PlusIcon } from './icons';
export function QuoteButton({ product }: { product: Pick<Product, 'id' | 'name'> }) {
  const { ids, toggle } = useQuote();
  const selected = ids.includes(product.id);
  const full = !selected && ids.length >= 30;
  return <button type="button" className={`button ${selected ? 'button-outline' : 'button-primary'}`} disabled={full} title={full ? 'Your selection is full (30 products). Remove a product before adding another.' : undefined} aria-label={full ? 'Selection full: maximum 30 products. Remove a product to add another.' : `${selected ? 'Remove' : 'Add'} ${product.name} ${selected ? 'from' : 'to'} quote selection`} aria-pressed={selected} onClick={() => toggle(product.id)}>{selected ? 'Added to your selection' : full ? 'Selection full' : 'Add to your quote'}{selected ? <CheckIcon/> : <PlusIcon/>}</button>;
}
