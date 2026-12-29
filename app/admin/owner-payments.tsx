"use client";

import { newRequestKey } from "@/lib/request-key";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PaymentQuoteSummary, PaymentsConfiguration } from "@/lib/server/payments";
import styles from "./owner-payments.module.css";

const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

async function paymentData(endpoint: string, signal?: AbortSignal): Promise<{ quotes: PaymentQuoteSummary[]; configuration: PaymentsConfiguration }> {
  const response = await fetch(endpoint, { cache: "no-store", signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Payment requests could not be loaded.");
  return result;
}

export default function OwnerPayments({ inquiryId }: { inquiryId: string }) {
  const [quotes, setQuotes] = useState<PaymentQuoteSummary[]>([]);
  const [configuration, setConfiguration] = useState<PaymentsConfiguration | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestKeys = useRef(new Map<string, string>());
  const endpoint = `/api/admin/inquiries/${inquiryId}/payment`;

  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await paymentData(endpoint, signal);
    if (!signal?.aborted) { setQuotes(result.quotes); setConfiguration(result.configuration); }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    void paymentData(endpoint, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setQuotes(result.quotes); setConfiguration(result.configuration); }
    }).catch((problem) => {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Please try again.");
    });
    return () => controller.abort();
  }, [endpoint]);

  return <section className={styles.payments} aria-labelledby="payment-heading">
    <div className={styles.heading}><h3 id="payment-heading">Approved payments</h3><span>{configuration?.available ? `${configuration.mode} mode` : "Payments disabled"}</span></div>
    <p>Confirm the amount and terms with the customer, then prepare a private payment link. Include any agreed taxes and delivery costs.</p>
    {configuration && !configuration.available && <p className={styles.note}>You can prepare a request here. Online payment becomes available after Stripe and its webhook are configured.</p>}
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (pending) return;
      const form = event.currentTarget;
      const values = new FormData(form);
      const amount = String(values.get("amount") || "").trim();
      if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(amount)) { setError("Enter a USD amount with at most two decimal places."); return; }
      const [whole, fraction = ""] = amount.split(".");
      const amountCents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
      if (amountCents < 50 || amountCents > 99999999) { setError("Enter an amount between $0.50 and $999,999.99."); return; }
      const body = JSON.stringify({ amountCents, purpose: values.get("purpose"), description: String(values.get("description") || "").trim(), expiresInDays: Number(values.get("expiry")) });
      let key = requestKeys.current.get(body);
      if (!key) { key = newRequestKey(); requestKeys.current.set(body, key); }
      setPending(true); setError(""); setNotice("");
      try {
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "The payment request could not be prepared.");
        await load();
        form.reset();
        setNotice(result.replayed ? "The existing payment request is shown below." : "Payment request prepared. Review it before sharing the private link.");
      } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); }
      finally { setPending(false); }
    }}>
      <div className={styles.fields}>
        <label>Amount (USD)<input name="amount" inputMode="decimal" placeholder="500.00" required disabled={pending} maxLength={9} /></label>
        <label>Payment purpose<select name="purpose" disabled={pending}><option value="deposit">Project deposit</option><option value="full">Full payment</option></select></label>
      </div>
      <label>Approved payment description<input name="description" placeholder="Kitchen project deposit · approved estimate" required minLength={5} maxLength={500} disabled={pending} /></label>
      <label>Link expires in<select name="expiry" defaultValue="7" disabled={pending}><option value="1">1 day</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option></select></label>
      <button className={styles.primary} disabled={pending || !configuration}>{pending ? "Saving…" : "Prepare payment request"}</button>
    </form>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.note}>{notice}</p>}
    <div className={styles.requests} role="group" aria-label="Prepared payment requests">
      {quotes.map((quote) => <article key={quote.id} className={styles.request}>
        <div className={styles.summary}><strong>{money(quote.amountCents)}</strong><span>{quote.mode} · {quote.status}</span></div>
        <p>{quote.description}</p>
        <p>{quote.purpose === "deposit" ? "Deposit" : "Full payment"} · Expires {new Date(quote.expiresAt).toLocaleDateString("en-US")}</p>
        {quote.paidAt && <p>Payment confirmed {new Date(quote.paidAt).toLocaleString("en-US")}</p>}
        {quote.checkoutPending && <p className={styles.note}>Checkout is awaiting confirmation. Reconcile the original session in Stripe before issuing another request.</p>}
        {quote.status !== "revoked" && <>
          <label>Private payment link<input readOnly value={quote.paymentUrl} onFocus={(event) => event.currentTarget.select()} /></label>
          <div className={styles.actions}>
            <button type="button" onClick={async () => {
              try { await navigator.clipboard.writeText(quote.paymentUrl); setNotice("Private payment link copied."); }
              catch { setNotice("Select and copy the private link above."); }
            }}>Copy link</button>
            <a href={quote.paymentUrl} target="_blank" rel="noreferrer">Review request ↗</a>
          </div>
        </>}
        {quote.status === "open" && !quote.checkoutStartedAt && <button type="button" disabled={pending} onClick={async () => {
          setPending(true); setError(""); setNotice("");
          try {
            const response = await fetch(endpoint, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quoteId: quote.id }) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "The request could not be revoked.");
            await load(); setNotice(result.message);
          } catch (problem) { setError(problem instanceof Error ? problem.message : "Please try again."); }
          finally { setPending(false); }
        }}>Revoke unused link</button>}
      </article>)}
    </div>
  </section>;
}
