import { packed, quoteSteps, RECEIVE_OPTIONS, storeStock } from "@/lib/quote";
import type { QuoteOrder } from "@/lib/quote";
import { cartTotals, formatMoney } from "@/lib/shop";
import styles from "./workspace.module.css";

const CONFIRMATIONS: Record<string, string> = { sent: "Accepted by the email provider", failed: "Not sent yet, trying again", "dead-letter": "Could not be sent. Please contact the customer yourself." };

/** A quote from the cart, exactly as the customer saw it when they sent it. `open` is false once the store is done with it. */
export default function OwnerOrder({ order, open, confirmation, emailConfigured }: { order: QuoteOrder; open: boolean; confirmation: string | null; emailConfigured: boolean }) {
  const totals = cartTotals(order.lines), priced = totals.unpriced < order.lines.length;
  return <section aria-label="Quote request">
    {open && <div className={styles.steps} data-print-hide><h3>Before you send the quote</h3><ul>{quoteSteps(order).map((step) => <li key={step}>{step}</li>)}</ul></div>}
    <h3>Products to quote</h3>
    <div className={styles.productTable}><table className={styles.order}>
      <thead><tr><th scope="col">Quantity</th><th scope="col">Product</th>{priced ? <><th scope="col">Each</th><th scope="col">Total</th></> : <th scope="col">Price</th>}</tr></thead>
      <tbody>{order.lines.map((line) => {
        const { count, size, covers, code } = packed(line);
        return <tr key={line.id}>
          <td><strong>{count}</strong></td>
          <th scope="row">{line.name}<span className={styles.small}>{[code && `Code ${code}`, size && `Size ${size}`, covers && `Covers ${covers}`, storeStock(line), line.pickup && "Local pickup only", line.sample && "Sample"].filter(Boolean).join(" · ")}</span></th>
          <td>{line.price ? <>{line.price.saveCents > 0 && <s>{formatMoney(line.price.listCents)}</s>} {formatMoney(line.price.priceCents)}</> : "Needs a price"}</td>
          {priced && <td>{line.price ? formatMoney(line.price.priceCents * line.quantity) : "—"}</td>}
        </tr>;
      })}</tbody>
    </table></div>
    <dl className={styles.orderFacts}>
      {totals.saveCents > 0 && <div><dt>List price</dt><dd>{formatMoney(totals.listCents)}</dd></div>}
      {totals.dealCents > 0 && <div><dt>Deals</dt><dd>−{formatMoney(totals.dealCents)}</dd></div>}
      {totals.ownCents > 0 && <div><dt>{order.discountName || "Customer"} discount</dt><dd>{order.discountPercent}%, −{formatMoney(totals.ownCents)}</dd></div>}
      <div><dt>Total before tax and delivery</dt><dd>{priced ? formatMoney(totals.totalCents) : "To be quoted"}{totals.unpriced > 0 && priced && `, not counting ${totals.unpriced} without a price`}</dd></div>
      <div><dt>{order.receive === "delivery" ? "Deliver to" : "How they get it"}</dt><dd>{order.receive === "delivery" ? order.address || RECEIVE_OPTIONS.delivery : RECEIVE_OPTIONS.pickup}</dd></div>
      {order.job && <div><dt>Job name or PO number</dt><dd>{order.job}</dd></div>}
      {order.company && <div><dt>Trade account</dt><dd>{order.company}</dd></div>}
      {order.extras && <div><dt>Also asked us to quote</dt><dd>{order.extras.join(", ")}</dd></div>}
    </dl>
    <p className={styles.small} data-print-hide>Email to the customer: {confirmation === null ? "Not sent. The customer saw the confirmation on the website" : CONFIRMATIONS[confirmation] || (emailConfigured ? "Waiting to be sent" : "Waiting, because no email service is connected")}</p>
  </section>;
}
