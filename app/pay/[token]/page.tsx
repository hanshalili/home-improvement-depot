import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicPaymentQuote } from "@/lib/server/payments";
import { PaymentAction } from "./payment-action";
import styles from "./payment.module.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Your approved project payment",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function PaymentPage({params}:{params:Promise<{token:string}>}){
  const {token}=await params;
  let quote:ReturnType<typeof publicPaymentQuote>;
  try{quote=publicPaymentQuote(token);}catch{notFound();}
  const payable=quote.configuration.available&&quote.status!=="paid"&&quote.status!=="revoked"&&!quote.expired&&!quote.checkoutExpired;
  return <main id="main-content" className={`page-main ${styles.page}`}><section className={styles.panel}>
    <p className="eyebrow">YOUR APPROVED PROJECT PAYMENT</p>
    <h1>{quote.status==="paid"?"Payment confirmed.":"One step closer."}</h1>
    <p>{quote.description}</p>
    <dl className={styles.summary}><div><dt>{quote.purpose==="deposit"?"Approved deposit":"Approved project payment"}</dt><dd>{new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(quote.amountCents/100)}</dd></div><div><dt>Payment request expires</dt><dd>{new Date(quote.expiresAt).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"})}</dd></div></dl>
    {quote.status==="paid"?<p className={styles.notice}>The payment provider has confirmed this payment. Our team will follow up about your project.</p>:quote.status==="revoked"||quote.expired||quote.checkoutExpired?<p className={styles.notice}>This payment request is no longer available. Please contact the showroom for an updated quote.</p>:!quote.configuration.available?<p className={styles.notice}>Online payment is not configured for this preview. Your approved quote is saved. Contact the showroom to arrange payment.</p>:quote.mode==="test"?<p className={styles.notice}>Test checkout only. This request uses Stripe’s test environment and does not collect a real payment.</p>:null}
    {payable&&<PaymentAction token={token}/>}
    <a className="text-link" href="tel:+17606884868">Call the showroom: (760) 688-4868</a>
    <p className={styles.note}>Pay only if the amount and project description match the quote you approved with the showroom. Contact the store for questions about the project, taxes, cancellation, or refunds.</p>
  </section></main>;
}
