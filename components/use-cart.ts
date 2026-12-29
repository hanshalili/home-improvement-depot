'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { MAX_CART_LINES } from '@/lib/quote';
import type { CartLine, ShopItem } from '@/lib/shop';
import { createStoredSelection, without } from '@/lib/stored-selection';

/** Holds only product ids and quantities, starting from the list a visitor saved before the shop had a cart. Prices always come from the server. */
const cart = createStoredSelection({ key: 'hidepot-cart-v2', legacyKey: 'hidepot-quote-v2', maxItems: MAX_CART_LINES });
export const setCartQuantity = (id: string, quantity: number) => cart.update({ ...cart.read(), [id]: quantity });
export const removeFromCart = (id: string) => cart.update(without(cart.read(), id));
export const readCart = cart.read;
export const replaceCart = cart.update;
export const clearCart = () => cart.update({});
export const useCart = cart.useSelection;
export function useCartCount(): number { return Object.values(useCart()).reduce((sum, quantity) => sum + quantity, 0); }

/** Returns false when the cart already holds as many different products as a quote can carry. */
export function addToCart(id: string, quantity: number): boolean {
  const items = cart.read();
  if (!(id in items) && Object.keys(items).length >= MAX_CART_LINES) return false;
  cart.update({ ...items, [id]: (items[id] || 0) + quantity });
  return true;
}

const RELOAD = 'hidepot-cart-reload';
/** Signing in or out changes the prices in a cart that is on screen. */
export const reloadCart = () => window.dispatchEvent(new Event(RELOAD));

let panel: { open: boolean; added: string } = { open: false, added: '' };
const CLOSED = panel;
const watchers = new Set<() => void>();
function setPanel(next: typeof panel) { panel = next; for (const watcher of watchers) watcher(); }
export const openCart = (added = '') => setPanel({ open: true, added });
export const closeCart = () => setPanel(CLOSED);
export function useCartPanel() {
  return useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => panel, () => CLOSED);
}

export interface CartCustomer { name: string; email: string; phone: string; discountPercent: number; levelName: string | null }
interface Loaded { items: Record<string, ShopItem>; customer: CartCustomer | null }

/** The cart with today's products and prices. Products the store no longer sells are taken out and reported. */
export function useCartLines() {
  const quantities = useCart();
  const ids = Object.keys(quantities);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const again = () => { setFailed(false); setLoaded(null); setAttempt((count) => count + 1); };
    window.addEventListener(RELOAD, again);
    return () => window.removeEventListener(RELOAD, again);
  }, []);
  const wanted = ids.filter((id) => !loaded?.items[id]).sort().join('\n');
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    // Always ask for the whole cart, so every price on screen is from the same moment.
    const all = Object.keys(cart.read());
    fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: all }), signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { items, customer } = await response.json() as { items: ShopItem[]; customer: CartCustomer | null };
        const found = Object.fromEntries(items.map((item) => [item.id, item]));
        const gone = all.filter((id) => !found[id]);
        setLoaded({ items: found, customer });
        setFailed(false);
        if (gone.length) { setRemoved(gone.length); gone.forEach(removeFromCart); }
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [wanted, attempt]);
  const lines: CartLine[] = ids.filter((id) => loaded?.items[id]).map((id) => ({ item: loaded!.items[id], quantity: quantities[id] }));
  return { lines, customer: loaded?.customer ?? null, empty: ids.length === 0, loading: Boolean(wanted) && !failed, failed, removed, reload: () => { setFailed(false); setLoaded(null); setAttempt(attempt + 1); } };
}
export type CartState = ReturnType<typeof useCartLines>;
