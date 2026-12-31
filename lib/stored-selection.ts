import { useSyncExternalStore } from 'react';

export const MAX_QUANTITY = 999;
export type Selection = Record<string, number>;
const EMPTY: Selection = {};
/** What the server shows. It cannot know what this browser kept, so this is not the same as an empty list. */
export const UNREAD: Selection = {};
function clampQuantity(value: unknown): number { return Math.min(MAX_QUANTITY, Math.max(1, Math.floor(Number(value)) || 1)); }

/** A list of ids and quantities kept in this browser and in step across its tabs. */
export function createStoredSelection({ key, legacyKey, maxItems }: { key: string; legacyKey?: string; maxItems: number }) {
  let current = EMPTY;
  let hydrated = false;
  const subscribers = new Set<() => void>();
  const notify = () => { for (const subscriber of subscribers) subscriber(); };
  function clean(value: unknown): Selection {
    if (Array.isArray(value)) return Object.fromEntries(value.filter((id): id is string => typeof id === 'string').slice(0, maxItems).map((id) => [id, 1]));
    if (!value || typeof value !== 'object') return EMPTY;
    return Object.fromEntries(Object.entries(value).slice(0, maxItems).map(([id, quantity]) => [id, clampQuantity(quantity)]));
  }
  function read(): Selection {
    if (!hydrated && typeof window !== 'undefined') {
      hydrated = true;
      try { current = clean(JSON.parse(localStorage.getItem(key) || (legacyKey && localStorage.getItem(legacyKey)) || '{}')); } catch { current = EMPTY; }
    }
    return current;
  }
  function subscribe(callback: () => void) {
    subscribers.add(callback);
    const onStorage = (event: StorageEvent) => { if (event.key === key) { hydrated = false; read(); notify(); } };
    window.addEventListener('storage', onStorage);
    return () => { subscribers.delete(callback); window.removeEventListener('storage', onStorage); };
  }
  function update(selection: Selection) {
    current = clean(selection);
    try { localStorage.setItem(key, JSON.stringify(current)); if (legacyKey) localStorage.removeItem(legacyKey); } catch { /* The selection remains available for the current tab. */ }
    notify();
  }
  return { read, update, useSelection: () => useSyncExternalStore(subscribe, read, () => UNREAD) };
}
export function without(selection: Selection, id: string): Selection { return Object.fromEntries(Object.entries(selection).filter(([key]) => key !== id)); }
