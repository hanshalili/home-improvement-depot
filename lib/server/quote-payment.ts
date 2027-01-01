import { randomUUID } from "node:crypto";
import { z } from "zod";
import { priceFor } from "../shop";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { getInquiry } from "./inquiries";
import { decryptPrivateData, encryptPrivateData } from "./privacy";
import { checkoutAvailable, createPaymentPage, paymentState, removePaymentPage } from "./shopify";
import type { PaidLine } from "./shopify";

const MAX_CENTS = 99_999_999;
const amount = z.number().int().min(0).max(MAX_CENTS);
const input = z.object({
  prices: z.record(z.string().max(180), amount.min(1)),
  deliveryCents: amount,
  other: z.object({ name: z.string().trim().min(2).max(120), cents: amount.min(1) }).strict().nullable(),
}).strict();

interface LinkRow { id: string; draft_id: string; encrypted_url: string; total_cents: number; created_at: number }
const linkOf = (inquiryId: string) => getDatabase().prepare("SELECT * FROM shopify_links WHERE inquiry_id=? ORDER BY created_at DESC LIMIT 1").get(inquiryId) as unknown as LinkRow | undefined;

/** `paid` is null when Shopify could not be asked. */
export interface QuotePayment { available: boolean; link: { url: string; totalCents: number; createdAt: number; paid: boolean | null; orderName: string } | null }
export async function getQuotePayment(inquiryId: string): Promise<QuotePayment> {
  const available = checkoutAvailable(), row = available ? linkOf(inquiryId) : undefined;
  if (!row) return { available, link: null };
  const state = await paymentState(row.draft_id).catch(() => null);
  return { available, link: { url: decryptPrivateData<{ url: string }>(row.encrypted_url).url, totalCents: state?.totalCents ?? row.total_cents, createdAt: row.created_at, paid: state && state.paid, orderName: state?.orderName ?? "" } };
}

/** The store's own prices for this one order. Our price list does not change, and nothing is sent to the customer. */
export async function createQuotePayment(inquiryId: string, body: unknown, ownerId: string, now = Date.now()): Promise<void> {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new ApiError(422, "Check the prices and the delivery cost.");
  const { prices, deliveryCents, other } = parsed.data;
  const inquiry = getInquiry(inquiryId);
  if (!inquiry?.order) throw new ApiError(404, "That quote request was not found.");
  const { order, email, reference } = inquiry;
  const lines: PaidLine[] = order.lines.map(({ id, name, code, size, quantity, price }) => {
    const cents = prices[id];
    if (!cents) throw new ApiError(422, `Enter a price for ${name}.`);
    return { name, code, size, quantity, price: price && price.priceCents === cents ? price : priceFor(cents, 0) };
  });
  if (other) lines.push({ name: other.name, code: null, quantity: 1, price: priceFor(other.cents, 0) });
  const earlier = linkOf(inquiryId);
  if (earlier) {
    if ((await paymentState(earlier.draft_id)).orderName) throw new ApiError(409, "This quote was already paid. Look at the order in Shopify.");
    // Two open links could be paid twice.
    await removePaymentPage(earlier.draft_id);
    getDatabase().prepare("DELETE FROM shopify_links WHERE id=?").run(earlier.id);
  }
  const page = await createPaymentPage({ lines, receive: order.receive, discountName: order.discountName, deliveryCents, email, reference });
  transaction((db) => {
    const id = randomUUID();
    db.prepare("INSERT INTO shopify_links(id,inquiry_id,draft_id,encrypted_url,total_cents,created_at) VALUES(?,?,?,?,?,?)").run(id, inquiryId, page.draftId, encryptPrivateData({ url: page.url }), page.totalCents, now);
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "payment.shopify-link", inquiryId, JSON.stringify({ totalCents: page.totalCents }), now);
  });
}
