'use client';
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

const STORAGE_KEY = 'hidepot-quote-v1';
let current: string[] = [];
const EMPTY: string[] = [];
let hydrated = false;
const subscribers = new Set<() => void>();
function read(): string[] {
  if (!hydrated && typeof window !== 'undefined') {
    hydrated = true;
    try { const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); current = Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(0, 30) : []; } catch { current = []; }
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
function update(ids: string[]) {
  current = [...new Set(ids)].slice(0, 30);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)); } catch { /* Selection remains available for the current tab. */ }
  notify();
}
interface QuoteContextValue { ids: string[]; toggle: (id: string) => void; remove: (id: string) => void; clear: () => void; }
const QuoteContext = createContext<QuoteContextValue | null>(null);
export function QuoteProvider({ children }: { children: ReactNode }) {
  const ids = useSyncExternalStore(subscribe, read, () => EMPTY);
  return <QuoteContext.Provider value={{ ids, toggle: (id) => update(ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]), remove: (id) => update(ids.filter((value) => value !== id)), clear: () => update([]) }}>{children}</QuoteContext.Provider>;
}
export function useQuote() { const context = useContext(QuoteContext); if (!context) throw new Error('Quote selection must be used inside QuoteProvider.'); return context; }
