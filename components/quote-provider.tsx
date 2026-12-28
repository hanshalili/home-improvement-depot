'use client';
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

export const MAX_ITEMS = 30;
export const MAX_QUANTITY = 999;
type Selection = Record<string, number>;
const STORAGE_KEY = 'hidepot-quote-v2';
const LEGACY_KEY = 'hidepot-quote-v1';
const EMPTY: Selection = {};
let current: Selection = EMPTY;
let hydrated = false;
const subscribers = new Set<() => void>();
function clampQuantity(value: unknown): number { return Math.min(MAX_QUANTITY, Math.max(1, Math.floor(Number(value)) || 1)); }
function clean(value: unknown): Selection {
  if (Array.isArray(value)) return Object.fromEntries(value.filter((id): id is string => typeof id === 'string').slice(0, MAX_ITEMS).map((id) => [id, 1]));
  if (!value || typeof value !== 'object') return EMPTY;
  return Object.fromEntries(Object.entries(value).slice(0, MAX_ITEMS).map(([id, quantity]) => [id, clampQuantity(quantity)]));
}
function read(): Selection {
  if (!hydrated && typeof window !== 'undefined') {
    hydrated = true;
    try { current = clean(JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY) || '{}')); } catch { current = EMPTY; }
  }
  return current;
}
function notify() { for (const subscriber of subscribers) subscriber(); }
function subscribe(callback: () => void) {
  subscribers.add(callback);
  const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) { hydrated = false; read(); notify(); } };
  window.addEventListener('storage', onStorage);
  return () => { subscribers.delete(callback); window.removeEventListener('storage', onStorage); };
}
function update(selection: Selection) {
  current = clean(selection);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)); localStorage.removeItem(LEGACY_KEY); } catch { /* Selection remains available for the current tab. */ }
  notify();
}
function without(selection: Selection, id: string): Selection { return Object.fromEntries(Object.entries(selection).filter(([key]) => key !== id)); }
interface QuoteContextValue { ids: string[]; quantities: Selection; toggle: (id: string) => void; setQuantity: (id: string, quantity: number) => void; remove: (id: string) => void; clear: () => void; }
const QuoteContext = createContext<QuoteContextValue | null>(null);
export function QuoteProvider({ children }: { children: ReactNode }) {
  const quantities = useSyncExternalStore(subscribe, read, () => EMPTY);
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
