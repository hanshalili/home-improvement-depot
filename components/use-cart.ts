'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { quoteReason } from '@/lib/checkout';
import { CART_KEY, LIST_KEY } from '@/lib/cart-glance';
import { MAX_CART_LINES } from '@/lib/quote';
import type { CartLine, ShopItem } from '@/lib/shop';
import { createStoredSelection, UNREAD, without } from '@/lib/stored-selection';

/** Holds only product ids and quantities, starting from the list a visitor saved before the shop had a cart. Prices always come from the server. */
const cart = createStoredSelection({ key: CART_KEY, legacyKey: LIST_KEY, maxItems: MAX_CART_LINES });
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

/** The product taken out last, so one press can put it back where it was. Forgotten when the cart closes. */
export interface TakenOut { id: string; name: string; quantity: number; at: number; back: boolean }
let takenOut: TakenOut | null = null;
function setTakenOut(next: TakenOut | null) { if (next === takenOut) return; takenOut = next; tell(); }
export function takeOut(id: string, name: string) {
  const items = cart.read();
  setTakenOut({ id, name, quantity: items[id] || 1, at: Object.keys(items).indexOf(id), back: false });
  removeFromCart(id);
}
export function putBack() {
  if (!takenOut) return;
  const { id, quantity, at } = takenOut, items = Object.entries(cart.read()).filter(([other]) => other !== id);
  items.splice(at, 0, [id, quantity]);
  setTakenOut({ ...takenOut, back: true });
  cart.update(Object.fromEntries(items));
}
export const forgetTakenOut = () => setTakenOut(null);
export const useTakenOut = () => useSyncExternalStore(watch, () => takenOut, () => null);

export interface CartCustomer { name: string; email: string; phone: string; discountPercent: number; levelName: string | null }
/** `old` is from an earlier look at the cart. It is shown while the server is asked again, so prices are always checked. */
interface Loaded { items: Record<string, ShopItem>; customer: CartCustomer | null; checkout: boolean; old?: boolean }
/** What the server said last, so a cart that is opened again is there at once. */
let known: Loaded | null = null;

const RELOAD = 'hidepot-cart-reload';
/** Signing in or out changes the prices in a cart that is on screen. */
export function reloadCart() { known = null; window.dispatchEvent(new Event(RELOAD)); }

let panel: { open: boolean; added: string; name: string } = { open: false, added: '', name: '' };
/** How many times the cart closed after something was added. The number on the cart button pulses then, when it can be seen again. */
let landed = 0;
const CLOSED = panel;
const watchers = new Set<() => void>();
function tell() { for (const watcher of watchers) watcher(); }
function setPanel(next: typeof panel) { panel = next; tell(); }
/** `name` lets the cart say what was added right away, before its prices arrive. */
export const openCart = (added = '', name = '') => setPanel({ open: true, added, name });
export const closeCart = () => { if (!panel.open) return; if (panel.added) landed += 1; setPanel(CLOSED); };
const watch = (watcher: () => void) => { watchers.add(watcher); return () => { watchers.delete(watcher); }; };
export const useCartPanel = () => useSyncExternalStore(watch, () => panel, () => CLOSED);
export const useCartLanded = () => useSyncExternalStore(watch, () => landed, () => 0);

/** The cart with today's products and prices. Products the store no longer sells are taken out and reported. */
export function useCartLines() {
  const quantities = useCart();
  const ids = Object.keys(quantities);
  const [loaded, setLoaded] = useState<Loaded | null>(() => known && { ...known, old: true });
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState(false);
  const [removed, setRemoved] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const again = () => { setFailed(false); setLoaded(null); setAttempt((count) => count + 1); };
    window.addEventListener(RELOAD, again);
    return () => window.removeEventListener(RELOAD, again);
  }, []);
  const missing = ids.filter((id) => !loaded?.items[id]);
  const wanted = (loaded?.old ? [...ids] : [...missing]).sort().join('\n');
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    // Always ask for the whole cart, so every price on screen is from the same moment.
    const all = Object.keys(cart.read());
    fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: all }), signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { items, customer, checkout } = await response.json() as { items: ShopItem[]; customer: CartCustomer | null; checkout: boolean };
        const found = Object.fromEntries(items.map((item) => [item.id, item]));
        const gone = all.filter((id) => !found[id]);
        known = { items: found, customer, checkout };
        setLoaded(known);
        setChecked(true);
        setFailed(false);
        if (gone.length) { setRemoved(gone.length); gone.forEach(removeFromCart); }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // Prices from an earlier look are not kept on screen when they cannot be checked.
        known = null;
        setLoaded((now) => now?.old ? null : now);
        setFailed(true);
      });
    return () => controller.abort();
  }, [wanted, attempt]);
  const lines: CartLine[] = ids.filter((id) => loaded?.items[id]).map((id) => ({ item: loaded!.items[id], quantity: quantities[id] }));
  return {
    lines, customer: loaded?.customer ?? null, removed, failed,
    /** True when this cart can be paid for now. Every other cart is a quote request. */
    payable: Boolean(loaded?.checkout) && ids.length > 0 && !failed && ids.every((id) => loaded!.items[id]) && !quoteReason(lines.map(({ item }) => item)),
    /** Products whose name and price have not arrived yet. */
    waiting: failed ? [] : missing,
    /** False until this browser's cart has been read, when nobody can say yet whether it is empty. */
    read: quantities !== UNREAD,
    empty: ids.length === 0,
    loading: Boolean(wanted) && !failed,
    /** The server has answered at least once since this cart was opened. */
    checked,
    /** Asks again for every product. What is on screen stays there meanwhile. */
    reload: () => { setFailed(false); setLoaded((now) => now && { ...now, old: true }); setAttempt(attempt + 1); },
  };
}
export type CartState = ReturnType<typeof useCartLines>;
