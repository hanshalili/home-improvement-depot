"use client";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { QuoteOrder } from "@/lib/quote";
import { formatMoney } from "@/lib/shop";
import type { QuotePayment } from "@/lib/server/quote-payment";
import OwnerPayments from "./owner-payments";
import styles from "./owner-payments.module.css";

const centsOf = (text: FormDataEntryValue | null) => { const value = String(text ?? "").replace(/[$,\s]/g, ""); return /^\d{1,6}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : null; };
const dollars = (cents: number) => (cents / 100).toFixed(2);

/** Turns a quote into a page where the customer pays. The store copies the link and sends it itself. */
export default function OwnerShopify({ inquiryId, order }: { inquiryId: string; order: QuoteOrder | undefined }) {
  const [payment, setPayment] = useState<QuotePayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [again, setAgain] = useState(false);
  const endpoint = `/api/admin/inquiries/${inquiryId}/shopify`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPayment(result);
    }).catch(() => { if (!controller.signal.aborted) setError("The payment link could not be loaded. Close this request and open it again."); });
    return () => controller.abort();
  }, [endpoint]);
  if (payment && (!payment.available || !order)) return <OwnerPayments inquiryId={inquiryId}/>;
  if (!payment || !order) return error ? <p role="alert">{error}</p> : null;
  const { link } = payment;
  async function make(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const prices = order!.lines.map(({ id }, index) => [id, centsOf(data.get(`price-${index}`))] as const);
    const deliveryCents = order!.receive === "delivery" ? centsOf(data.get("delivery")) : 0;
    const name = String(data.get("other-name") || "").trim(), typed = String(data.get("other") || "").trim(), cents = typed ? centsOf(typed) : null;
    if (prices.some(([, value]) => !value) || deliveryCents === null) { setError("Enter every price as dollars, such as 125 or 125.50. Use 0 for free delivery."); return; }
    if (Boolean(name) !== Boolean(typed) || (typed && !cents)) { setError("For anything else, enter both what it is and its price."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prices: Object.fromEntries(prices), deliveryCents, other: cents ? { name, cents } : null }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPayment(result); setAgain(false); setCopied(false);
    } catch (problem) { setError(problem instanceof Error && problem.message ? problem.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <section className={styles.payments} aria-labelledby="shopify-heading">
    <div className={styles.heading}><h3 id="shopify-heading">Payment link</h3><span>Test, no real money</span></div>
    {link && <article className={styles.request}>
      <div className={styles.summary}><strong>{formatMoney(link.totalCents)}</strong><span>{link.paid ? `Paid, order ${link.orderName}` : link.paid === null ? "Shopify did not answer" : link.orderName ? `Order ${link.orderName}, not paid in full` : "Not paid yet"}</span></div>
      {!link.orderName && <><label>Payment link<input readOnly value={link.url} onFocus={(event) => event.currentTarget.select()}/></label>
        <p>Shopify adds any tax when the customer enters their address. Send this link yourself. Nothing was sent to the customer.</p>
        <div className={styles.actions}><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(link.url); setCopied(true); } catch { setError("Select the link above and copy it."); } }}>{copied ? "Copied ✓" : "Copy link"}</button><a href={link.url} target="_blank" rel="noreferrer">Open it ↗</a>{!again && <button type="button" onClick={() => setAgain(true)}>Change the prices</button>}</div></>}
    </article>}
    {(!link || again) && <form onSubmit={make}>
      <p>{link ? "The link above stops working when you make a new one." : "Set the agreed prices, and the customer can pay on Shopify’s page."}</p>
      {order.lines.map((line, index) => <label key={line.id}>{line.quantity} x {line.name}{line.size && ` (${line.size})`}, price each<input name={`price-${index}`} inputMode="decimal" required disabled={busy} defaultValue={line.price ? dollars(line.price.priceCents) : ""} placeholder="0.00"/></label>)}
      <div className={styles.fields}><label>Anything else (optional)<input name="other-name" maxLength={120} disabled={busy} placeholder="Fillers and toe kick"/></label><label>Its price<input name="other" inputMode="decimal" disabled={busy} placeholder="0.00"/></label></div>
      {order.receive === "delivery" ? <label>Delivery cost<input name="delivery" inputMode="decimal" required disabled={busy} placeholder="0.00"/></label> : <p>The customer picks this up, so there is no delivery cost.</p>}
      <button className={styles.primary} disabled={busy}>{busy ? "Making the link…" : link ? "Make a new payment link" : "Make a payment link"}</button>
    </form>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
