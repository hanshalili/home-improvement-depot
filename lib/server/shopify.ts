import { z } from "zod";
import { isShopifyAddress } from "../checkout";
import type { Estimate } from "../checkout";
import type { Price } from "../shop";
import { ApiError } from "./errors";
import { shopMode } from "./shop";

const VERSION = "2026-10";
const unavailable = () => new ApiError(502, "The payment page could not be opened. Please try again, or send a quote request instead.");

interface Connection { store: string; id: string; secret: string }
/**
 * Test checkout only. It needs the preview shop, which refuses to run on a public address, so the live site can never use it.
 * It works with a Shopify test store, or with the one real store named in SHOPIFY_TEST_STORE for orders made with Shopify's test gateway.
 * Paying for real needs its own switch, real prices and the store's approval. None of those exist yet.
 */
function connection(): Connection | null {
  const { SHOPIFY_CHECKOUT, SHOPIFY_STORE: store = "", SHOPIFY_CLIENT_ID: id = "", SHOPIFY_CLIENT_SECRET: secret = "" } = process.env;
  return SHOPIFY_CHECKOUT === "test" && shopMode() === "preview" && /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(store) && id && secret ? { store, id, secret } : null;
}
export const checkoutAvailable = (): boolean => connection() !== null;

/** Shopify gives out a pass for 24 hours at a time. It stays in memory and is never saved. */
let pass: { key: string; token: string; until: number } | null = null;
export const forgetShopifyPass = (): void => { pass = null; };

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000), redirect: "error" });
  if (!response.ok) throw new Error(`Shopify answered ${response.status}`);
  return response.json();
}
async function ask<T>({ store }: Connection, token: string, query: string, variables: unknown): Promise<T> {
  const answer = await post(`https://${store}/admin/api/${VERSION}/graphql.json`, { "X-Shopify-Access-Token": token }, { query, variables }) as { data?: T; errors?: unknown };
  if (answer.errors || !answer.data) throw new Error("Shopify refused the question");
  return answer.data;
}
async function connect(at: Connection): Promise<string> {
  const key = `${at.store} ${at.id}`;
  if (pass?.key === key && pass.until > Date.now()) return pass.token;
  const given = await post(`https://${at.store}/admin/oauth/access_token`, {}, { grant_type: "client_credentials", client_id: at.id, client_secret: at.secret }) as { access_token?: string; expires_in?: number };
  if (!given.access_token) throw new Error("Shopify gave no access");
  const { shop } = await ask<{ shop: { myshopifyDomain: string; plan: { partnerDevelopment: boolean } } }>(at, given.access_token, "{ shop { myshopifyDomain plan { partnerDevelopment } } }", {});
  const chosen = process.env.SHOPIFY_TEST_STORE === at.store && shop.myshopifyDomain === at.store;
  if (!shop.plan.partnerDevelopment && !chosen) throw new ApiError(503, "Test checkout is not set up for this Shopify store.");
  pass = { key, token: given.access_token, until: Date.now() + (Number(given.expires_in) || 0) * 1000 - 300_000 };
  return pass.token;
}
async function shopify<T>(query: string, variables: unknown): Promise<T> {
  const at = connection();
  if (!at) throw new ApiError(503, "Online checkout is not available. Please send a quote request instead.");
  try { return await ask<T>(at, await connect(at), query, variables); }
  catch (error) {
    if (error instanceof ApiError) throw error;
    pass = null;
    // The reason is for the store's own log. It never holds a key or a customer's details.
    console.error("Shopify checkout:", error instanceof Error ? error.message : "unknown problem");
    throw unavailable();
  }
}

export interface PaidLine { name: string; code: string | null; size?: string; quantity: number; price: Price }
export interface PaidOrder {
  lines: PaidLine[]; receive: "delivery" | "pickup"; discountName?: string;
  /** Set when the store has agreed on a delivery price. Otherwise the customer chooses from the store's delivery prices. */
  deliveryCents?: number; email?: string; reference?: string;
}
const money = (cents: number) => ({ amount: (cents / 100).toFixed(2), currencyCode: "USD" });
const cents = (set: { shopMoney: { amount: string } }) => Math.round(Number(set.shopMoney.amount) * 100);

function draft({ lines, receive, discountName, deliveryCents, email, reference }: PaidOrder) {
  const agreed = receive === "pickup" ? { title: "Pick up at the showroom", priceWithCurrency: money(0) } : deliveryCents === undefined ? null : { title: "Delivery", priceWithCurrency: money(deliveryCents) };
  return {
    lineItems: lines.map(({ name, code, size, quantity, price }) => ({
      title: name.slice(0, 255), quantity, originalUnitPriceWithCurrency: money(price.listCents), taxable: true, requiresShipping: receive === "delivery",
      ...(code ? { sku: code } : {}),
      // Taken off each piece, so the rounding is the same as on our own pages.
      ...(price.saveCents > 0 ? { appliedDiscount: { title: discountName || "Your discount", valueType: "FIXED_AMOUNT", value: price.saveCents / 100, amountWithCurrency: money(price.saveCents) } } : {}),
      ...(size ? { customAttributes: [{ key: "Size", value: size.slice(0, 255) }] } : {}),
    })),
    ...(agreed ? { shippingLine: agreed } : {}), ...(email ? { email } : {}),
    tags: ["Website", "TEST"], note: reference ? `Website quote ${reference}` : "Website cart",
  };
}
const added = ({ lines }: PaidOrder) => lines.reduce((sum, { price, quantity }) => sum + price.priceCents * quantity, 0);

type Answer<T> = T & { userErrors: { message: string }[] };
interface Sums { subtotalPriceSet: { shopMoney: { amount: string } }; totalTaxSet: { shopMoney: { amount: string } }; totalPriceSet: { shopMoney: { amount: string } } }
const SUMS = "subtotalPriceSet { shopMoney { amount } } totalTaxSet { shopMoney { amount } } totalPriceSet { shopMoney { amount } }";

export async function estimate(order: PaidOrder, zip: string): Promise<Estimate> {
  const pickup = order.receive === "pickup", at = pickup ? "92243" : zip;
  const shippingAddress = { countryCode: "US", zip: at, ...(/^9([0-5]|6[01])/.test(at) ? { provinceCode: "CA" } : {}) };
  const { draftOrderCalculate: { calculatedDraftOrder: sums, userErrors } } = await shopify<{ draftOrderCalculate: Answer<{ calculatedDraftOrder: Sums & { availableShippingRates: { title: string; price: { amount: string } }[] } | null }> }>(
    `mutation($input: DraftOrderInput!) { draftOrderCalculate(input: $input) { calculatedDraftOrder { ${SUMS} availableShippingRates { title price { amount } } } userErrors { message } } }`, { input: { ...draft(order), shippingAddress } });
  if (!sums || userErrors.length || cents(sums.subtotalPriceSet) !== added(order)) throw unavailable();
  const taxCents = cents(sums.totalTaxSet), before = cents(sums.totalPriceSet);
  if (pickup) return { deliveryCents: 0, deliveryName: "", taxCents, totalCents: before };
  const cheapest = sums.availableShippingRates.map(({ title, price }) => ({ title, cents: Math.round(Number(price.amount) * 100) })).sort((left, right) => left.cents - right.cents)[0];
  return cheapest ? { deliveryCents: cheapest.cents, deliveryName: cheapest.title, taxCents, totalCents: before + cheapest.cents } : { deliveryCents: null, deliveryName: "", taxCents, totalCents: before };
}

export interface PaymentPage { draftId: string; url: string; totalCents: number }
/** Makes an unpaid order in Shopify and returns the page where the customer pays for it. */
export async function createPaymentPage(order: PaidOrder): Promise<PaymentPage> {
  const { draftOrderCreate: { draftOrder: made, userErrors } } = await shopify<{ draftOrderCreate: Answer<{ draftOrder: Sums & { id: string; invoiceUrl: string | null } | null }> }>(
    `mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) { draftOrder { id invoiceUrl ${SUMS} } userErrors { message } } }`, { input: draft(order) });
  if (!made || userErrors.length || !made.invoiceUrl || !isShopifyAddress(made.invoiceUrl) || cents(made.subtotalPriceSet) !== added(order)) throw unavailable();
  return { draftId: made.id, url: made.invoiceUrl, totalCents: cents(made.totalPriceSet) };
}

export interface PaymentState { paid: boolean; orderName: string; totalCents: number }
/** Asks Shopify itself. Coming back to our website never counts as having paid. */
export async function paymentState(draftId: string): Promise<PaymentState> {
  if (!z.string().regex(/^gid:\/\/shopify\/DraftOrder\/\d+$/).safeParse(draftId).success) throw new ApiError(422, "That payment could not be found.");
  const { draftOrder } = await shopify<{ draftOrder: { totalPriceSet: Sums["totalPriceSet"]; order: { name: string; test: boolean; displayFinancialStatus: string; totalPriceSet: Sums["totalPriceSet"] } | null } | null }>(
    "query($id: ID!) { draftOrder(id: $id) { totalPriceSet { shopMoney { amount } } order { name test displayFinancialStatus totalPriceSet { shopMoney { amount } } } } }", { id: draftId });
  if (!draftOrder) throw new ApiError(404, "That payment could not be found.");
  const { order } = draftOrder;
  // Shopify marks orders from its test gateway. Anything else is real money, which test checkout must never report as a finished test.
  if (order && !order.test) throw new ApiError(409, "This order was not paid as a test. Check it in Shopify before doing anything else.");
  return { paid: order?.displayFinancialStatus === "PAID", orderName: order?.name ?? "", totalCents: cents((order ?? draftOrder).totalPriceSet) };
}

/** Takes back a payment page that nobody paid on. Shopify refuses when it was paid in the meantime. */
export async function removePaymentPage(draftId: string): Promise<void> {
  const { draftOrderDelete: { deletedId } } = await shopify<{ draftOrderDelete: Answer<{ deletedId: string | null }> }>("mutation($input: DraftOrderDeleteInput!) { draftOrderDelete(input: $input) { deletedId userErrors { message } } }", { input: { id: draftId } });
  if (!deletedId) throw new ApiError(409, "The earlier payment link could not be taken back. Check in Shopify whether it was paid.");
}
