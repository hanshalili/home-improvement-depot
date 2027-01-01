'use client';
import type { Product } from '@/lib/types';
import { useQuote } from './quote-provider';
import { productName } from '@/lib/names';
import { CheckIcon, PlusIcon } from './icons';
import { useT } from './language';
export function QuoteButton({ product }: { product: Pick<Product, 'id' | 'name'> }) {
  const t = useT();
  const { ids, toggle } = useQuote();
  const selected = ids.includes(product.id);
  const full = !selected && ids.length >= 30, name = productName(t, product.name);
  return <button type="button" className={`button ${selected ? 'button-outline' : 'button-primary'}`} disabled={full} title={full ? t('Your selection is full (30 products). Remove a product before adding another.') : undefined} aria-label={full ? t('Selection full: maximum 30 products. Remove a product to add another.') : selected ? t('Remove {name} from quote selection', { name }) : t('Add {name} to quote selection', { name })} aria-pressed={selected} onClick={() => toggle(product.id)}>{selected ? t('Added to your selection') : full ? t('Selection full') : t('Add to your quote')}{selected ? <CheckIcon/> : <PlusIcon/>}</button>;
}
