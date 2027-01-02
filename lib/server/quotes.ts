import { createHash } from "node:crypto";
import { z } from "zod";
import { EXTRAS, isPickupOnly, MAX_CART_LINES, MAX_JOB, pickupNote } from "../quote";
import type { QuoteOrder } from "../quote";
import { sizeNote } from "../requested-size";
import { cartTotals, coverNote } from "../shop";
import type { Customer } from "./customers";
import { ApiError } from "./errors";
import { contactFields, storeRequest } from "./inquiries";
import { customerEmailAvailable } from "./notification-transport";
import { findShopItems } from "./shop";

const quantities = z.record(z.string().min(1).max(180), z.number().int().min(1).max(999))
  .refine((value) => Object.keys(value).length > 0, "Your cart is empty.")
  .refine((value) => Object.keys(value).length <= MAX_CART_LINES, `Choose up to ${MAX_CART_LINES} different products.`);
const schema = z.object({
  ...contactFields,
  receive: z.enum(["delivery", "pickup"], { error: "Choose delivery or pickup." }),
  address: z.string().trim().max(300).default(""),
  notes: z.string().trim().max(3000).default(""),
  job: z.string().trim().max(MAX_JOB, `Use up to ${MAX_JOB} characters.`).default(""),
  extras: z.array(z.enum(EXTRAS)).max(EXTRAS.length).default([]).transform((extras) => EXTRAS.filter((extra) => extras.includes(extra))),
  items: quantities,
  shownTotalCents: z.number().int().min(0),
}).strict().refine((value) => value.receive === "pickup" || value.address.length >= 5, { path: ["address"], message: "Enter the delivery address, or at least the city and ZIP code." });

/** The browser sends product ids and quantities. Prices, the discount and the total are always worked out here. */
export function requestQuote(input: unknown, idempotencyKey: string, customer: Customer | null) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiError(422, "Please check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { items: chosen, extras, job, shownTotalCents, website, receive, address, notes, name, email, phone } = parsed.data;
  const fingerprint = createHash("sha256").update(JSON.stringify([parsed.data, customer?.id ?? null])).digest("hex");
  return storeRequest(idempotencyKey, fingerprint, Boolean(website), () => {
    const available = new Map(findShopItems(Object.keys(chosen), customer?.discountPercent).map((item) => [item.id, item]));
    const lines = Object.entries(chosen).map(([id, quantity]) => {
      const item = available.get(id);
      if (!item) throw new ApiError(409, "A product in your cart is no longer available. Your cart has been updated, so please check it and send again.");
      const { code, name: itemName, price, stock, wait, sample, category } = item;
      // A floor's line says how much floor its boxes cover, so the store and the customer read the same thing.
      const size = [sizeNote(item), item.boxSquareFeet ? coverNote(quantity, item.boxSquareFeet) : ''].filter(Boolean).join(', ');
      return { id, code, name: itemName, size, quantity, price, stock, wait, sample, ...(isPickupOnly(category) ? { pickup: true as const } : {}) };
    });
    if (receive === "delivery" && pickupNote([...available.values()]) === "all") throw new ApiError(422, "Please check the highlighted fields.", { receive: ["Countertops are local pickup only. Choose pickup, and contact us to arrange a delivery."] });
    if (cartTotals(lines).totalCents !== shownTotalCents) throw new ApiError(409, "Prices changed while your cart was open. Please check the new total and send again.");
    const order: QuoteOrder = { lines, discountPercent: customer?.discountPercent ?? 0, discountName: customer?.levelName ?? "", receive, ...(receive === "delivery" ? { address } : {}), ...(job ? { job } : {}), ...(customer?.trade?.status === "approved" ? { company: customer.trade.company } : {}), ...(extras.length ? { extras } : {}) };
    return {
      type: "quote",
      payload: { name, email, phone, message: notes || "No notes were added.", quantities: chosen, order },
      items: lines.map(({ id, name: itemName }) => ({ id, name: itemName })),
      message: "Your quote request is with our team. We will confirm prices, availability and delivery with you before anything is ordered.",
      confirmCustomer: customerEmailAvailable(),
    };
  });
}
