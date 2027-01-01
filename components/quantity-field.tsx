'use client';
import { useT } from './language';
import { useState } from 'react';
import { MAX_QUANTITY } from '@/lib/stored-selection';

/** A value of 0 is shown as an empty box that still has to be filled in. */
export function QuantityField({ name, value, onChange, autoFocus }: { name: string; value: number; onChange: (quantity: number) => void; autoFocus?: boolean }) {
  // While typing, the box may be empty; the saved quantity only changes on a valid number.
  const t = useT();
  const [draft, setDraft] = useState<string | null>(null);
  return <div className="quantity-field"><button type="button" aria-label={t('Decrease quantity of {name}', { name })} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button><input type="number" inputMode="numeric" autoFocus={autoFocus} min={1} max={MAX_QUANTITY} aria-label={t('Quantity of {name}', { name })} value={draft ?? (value || '')} onChange={(event) => { setDraft(event.target.value); const next = Number(event.target.value); if (Number.isInteger(next) && next >= 1 && next <= MAX_QUANTITY) onChange(next); }} onBlur={() => { if (Number(draft) > MAX_QUANTITY) onChange(MAX_QUANTITY); setDraft(null); }}/><button type="button" aria-label={t('Increase quantity of {name}', { name })} disabled={value >= MAX_QUANTITY} onClick={() => onChange(value + 1)}>+</button></div>;
}
