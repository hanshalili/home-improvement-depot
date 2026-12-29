import assert from "node:assert/strict";
import { test } from "node:test";
import { orderText } from "../../lib/quote";
import { cartWith, cleanOrders, MAX_ORDERS, withOrder } from "../../lib/saved-orders";

const order = (id: string, name: string, reference?: string) => ({ id, name, items: { a: 1 }, at: 1, ...(reference ? { reference } : {}) });

test("damaged saved orders are left out instead of breaking the page", () => {
  assert.deepEqual(cleanOrders("no"), []);
  assert.deepEqual(cleanOrders([null, 3, { id: "x" }, { ...order("y", "Empty"), items: {} }, { ...order("z", "Bad"), items: { a: -2, b: "3" } }]), []);
  assert.deepEqual(cleanOrders([{ ...order("k", "Kept"), items: { a: 2, b: 0 }, extra: "gone" }]), [{ ...order("k", "Kept"), items: { a: 2 } }]);
});
test("saving a job again replaces it, and sent orders always stay", () => {
  const orders = [order("1", "Smith"), order("2", "Smith", "HID-1"), order("3", "")];
  assert.deepEqual(withOrder(orders, order("4", " smith ")).map(({ id }) => id), ["4", "2", "3"]);
  assert.deepEqual(withOrder(orders, order("5", "", "HID-2")).map(({ id }) => id), ["5", "1", "2", "3"]);
  assert.equal(withOrder(Array.from({ length: MAX_ORDERS }, (_, index) => order(`${index}`, `Job ${index}`)), order("new", "New")).length, MAX_ORDERS);
});
test("ordering again adds to the cart within its limits", () => {
  assert.deepEqual(cartWith({ a: 2 }, { a: 3, b: 1 }), { a: 5, b: 1 });
  assert.deepEqual(cartWith({ a: 998 }, { a: 5 }), { a: 999 });
  assert.equal(cartWith(Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`i${index}`, 1])), { b: 1 }), null);
});
test("the store's email starts with the job name", () => {
  assert.match(orderText({ lines: [], discountPercent: 0, discountName: "", receive: "pickup", job: "PO 118" }), /^Job name or PO number: PO 118/);
});
