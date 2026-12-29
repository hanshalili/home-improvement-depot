'use client';
import { useSyncExternalStore } from 'react';
import { newRequestKey } from '@/lib/request-key';
import { cleanOrders, withOrder } from '@/lib/saved-orders';
import type { SavedOrder } from '@/lib/saved-orders';
import type { Selection } from '@/lib/stored-selection';

/** Orders are kept in this browser, because the shop works without an account. */
const KEY = 'hidepot-orders-v1';
const NONE: SavedOrder[] = [];
let known: { text: string | null; orders: SavedOrder[] } = { text: null, orders: NONE };
const watchers = new Set<() => void>();

function read(): SavedOrder[] {
  let text: string | null = null;
  try { text = localStorage.getItem(KEY); } catch { return NONE; }
  if (text !== known.text) {
    let value: unknown = null;
    try { value = JSON.parse(text || '[]'); } catch { /* A damaged list counts as empty. */ }
    known = { text, orders: cleanOrders(value) };
  }
  return known.orders;
}
function write(orders: SavedOrder[]): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(orders)); } catch { return false; }
  for (const watcher of watchers) watcher();
  return true;
}
function subscribe(watcher: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === KEY || event.key === null) watcher(); };
  watchers.add(watcher);
  window.addEventListener('storage', onStorage);
  return () => { watchers.delete(watcher); window.removeEventListener('storage', onStorage); };
}
/** Returns false when this browser does not allow saving. */
export const saveOrder = (name: string, items: Selection, reference?: string) => write(withOrder(read(), { id: newRequestKey(), name: name.trim(), items, at: Date.now(), ...(reference ? { reference } : {}) }));
export const removeOrder = (id: string) => write(read().filter((order) => order.id !== id));
/** Null until the browser has been read. */
export const useOrders = () => useSyncExternalStore<SavedOrder[] | null>(subscribe, read, () => null);
