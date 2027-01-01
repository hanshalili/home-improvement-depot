import { z } from "zod";
import { quoteReason } from "../checkout";
import type { Estimate } from "../checkout";
import { MAX_CART_LINES } from "../quote";
import { sizeNote } from "../requested-size";
import { cartTotals, coverNote } from "../shop";
import type { Customer } from "./customers";
import { ApiError } from "./errors";
import { decryptPrivateData, encryptPrivateData } from "./privacy";
import { createPaymentPage, estimate, paymentState } from "./shopify";
import type { PaidOrder } from "./shopify";
import { findShopItems } from "./shop";

const items = z.record(z.string().min(1).max(180), z.number().int().min(1).max(999)).refine((value) => { const { length } = Object.keys(value); return length > 0 && length <= MAX_CART_LINES; });
const cart = { items, receive: z.enum(["delivery", "pickup"]) };
const estimateInput = z.object({ ...cart, zip: z.string().trim().regex(/^\d{5}$/).or(z.literal("")) }).strict().refine(({ receive, zip }) => receive === "pickup" || zip);
const checkoutInput = z.object({ ...cart, shownTotalCents: z.number().int().min(0) }).strict();

/** The browser sends ids and quantities only. Names, prices and the discount always come from our own list. */
function orderOf(chosen: Record<string, number>, receive: PaidOrder["receive"], customer: Customer | null): PaidOrder {
  const found = findShopItems(Object.keys(chosen), customer?.discountPercent);
  if (found.length !== Object.keys(chosen).length) throw new ApiError(409, "A product in your cart is no longer available. Your cart has been updated, so please check it and try again.");
  if (quoteReason(found)) throw new ApiError(409, "Our team needs to check this cart first. Please send a quote request.");
  return {
    receive, discountName: customer?.levelName ?? "", ...(customer ? { email: customer.email } : {}),
    lines: found.map((item) => ({ name: item.name, code: item.code, size: [sizeNote(item), item.boxSquareFeet ? coverNote(chosen[item.id], item.boxSquareFeet) : ""].filter(Boolean).join(", "), quantity: chosen[item.id], price: item.price! })),
  };
}

export function estimateCart(input: unknown, customer: Customer | null): Promise<Estimate> {
  const parsed = estimateInput.safeParse(input);
  if (!parsed.success) throw new ApiError(422, "Enter a 5-digit ZIP code.");
  return estimate(orderOf(parsed.data.items, parsed.data.receive, customer), parsed.data.zip);
}

export async function checkOutCart(input: unknown, customer: Customer | null): Promise<{ url: string; receipt: string }> {
  const parsed = checkoutInput.safeParse(input);
  if (!parsed.success) throw new ApiError(422, "This cart could not be read.");
  const order = orderOf(parsed.data.items, parsed.data.receive, customer);
  if (cartTotals(order.lines).totalCents !== parsed.data.shownTotalCents) throw new ApiError(409, "Prices changed while your cart was open. Please check the new total and try again.");
  const { draftId, url } = await createPaymentPage(order);
  // The browser keeps this sealed note, so nobody can look up another customer's order by guessing its number.
  return { url, receipt: encryptPrivateData({ draftId }) };
}

export async function checkReceipt(input: unknown): Promise<{ paid: boolean; orderName: string }> {
  const parsed = z.object({ receipt: z.string().min(1).max(1000) }).strict().safeParse(input);
  let draftId = "";
  try { draftId = decryptPrivateData<{ draftId: string }>(parsed.data!.receipt).draftId; } catch { throw new ApiError(422, "That payment could not be found."); }
  const { paid, orderName } = await paymentState(draftId);
  return { paid, orderName };
}
