'use client';
import { useState } from 'react';
import { MAX_QUANTITY } from '@/lib/stored-selection';

export function QuantityField({ name, value, onChange }: { name: string; value: number; onChange: (quantity: number) => void }) {
  // While typing, the box may be empty; the saved quantity only changes on a valid number.
  const [draft, setDraft] = useState<string | null>(null);
  return <div className="quantity-field"><button type="button" aria-label={`Decrease quantity of ${name}`} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button><input type="number" inputMode="numeric" min={1} max={MAX_QUANTITY} aria-label={`Quantity of ${name}`} value={draft ?? value} onChange={(event) => { setDraft(event.target.value); const next = Number(event.target.value); if (Number.isInteger(next) && next >= 1 && next <= MAX_QUANTITY) onChange(next); }} onBlur={() => { if (Number(draft) > MAX_QUANTITY) onChange(MAX_QUANTITY); setDraft(null); }}/><button type="button" aria-label={`Increase quantity of ${name}`} disabled={value >= MAX_QUANTITY} onClick={() => onChange(value + 1)}>+</button></div>;
}
