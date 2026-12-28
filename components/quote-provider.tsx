'use client';
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { createStoredSelection, without } from '@/lib/stored-selection';
import type { Selection } from '@/lib/stored-selection';

export const MAX_ITEMS = 30;
const { update, useSelection } = createStoredSelection({ key: 'hidepot-quote-v2', legacyKey: 'hidepot-quote-v1', maxItems: MAX_ITEMS });
interface QuoteContextValue { ids: string[]; quantities: Selection; toggle: (id: string) => void; setQuantity: (id: string, quantity: number) => void; remove: (id: string) => void; clear: () => void; }
const QuoteContext = createContext<QuoteContextValue | null>(null);
export function QuoteProvider({ children }: { children: ReactNode }) {
  const quantities = useSelection();
  const value: QuoteContextValue = {
    ids: Object.keys(quantities),
    quantities,
    toggle: (id) => update(id in quantities ? without(quantities, id) : { ...quantities, [id]: 1 }),
    setQuantity: (id, quantity) => { if (id in quantities) update({ ...quantities, [id]: quantity }); },
    remove: (id) => update(without(quantities, id)),
    clear: () => update({}),
  };
  return <QuoteContext.Provider value={value}>{children}</QuoteContext.Provider>;
}
export function useQuote() { const context = useContext(QuoteContext); if (!context) throw new Error('Quote selection must be used inside QuoteProvider.'); return context; }
