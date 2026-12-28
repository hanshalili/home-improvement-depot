'use client';
import { createStoredSelection, without } from '@/lib/stored-selection';

/** Holds only product codes and quantities. Prices always come from the server. */
const cart = createStoredSelection({ key: 'hidepot-cart-v1', maxItems: 100 });
export const addToCart = (sku: string, quantity: number) => { const items = cart.read(); cart.update({ ...items, [sku]: (items[sku] || 0) + quantity }); };
export const setCartQuantity = (sku: string, quantity: number) => cart.update({ ...cart.read(), [sku]: quantity });
export const removeFromCart = (sku: string) => cart.update(without(cart.read(), sku));
export const useCart = cart.useSelection;
export function useCartCount(): number { return Object.values(useCart()).reduce((sum, quantity) => sum + quantity, 0); }
