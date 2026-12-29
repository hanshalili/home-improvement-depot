import { availability, RECEIVE_OPTIONS } from "@/lib/quote";
import type { QuoteOrder } from "@/lib/quote";
import { cartTotals, formatMoney } from "@/lib/shop";
import styles from "./workspace.module.css";

const CONFIRMATIONS: Record<string, string> = { sent: "Accepted by the email provider", failed: "Not sent yet, trying again", "dead-letter": "Could not be sent. Please contact the customer yourself." };

/** A quote from the cart, exactly as the customer saw it when they sent it. */
export default function OwnerOrder({ order, confirmation, emailConfigured }: { order: QuoteOrder; confirmation: string | null; emailConfigured: boolean }) {
  const totals = cartTotals(order.lines);
  return <section aria-label="Quote request">
    <h3>Products to quote</h3>
    {order.company && <p><strong>Trade account:</strong> {order.company}</p>}
    {order.job && <p><strong>Job name or PO number:</strong> {order.job}</p>}
    <div className={styles.productTable}><table className={styles.order}>
      <thead><tr><th scope="col">Product</th><th scope="col">Qty</th><th scope="col">Each</th><th scope="col">Total</th></tr></thead>
      <tbody>{order.lines.map((line) => <tr key={line.id}>
        <th scope="row">{line.name}<span className={styles.small}>{line.size && `Size: ${line.size} · `}{line.code && `${line.code} · `}{availability(line)}{line.sample && " · sample"}</span></th>
        <td>{line.quantity}</td>
        <td>{line.price ? <>{line.price.saveCents > 0 && <s>{formatMoney(line.price.listCents)}</s>} {formatMoney(line.price.priceCents)}</> : "Needs a price"}</td>
        <td>{line.price ? formatMoney(line.price.priceCents * line.quantity) : "—"}</td>
      </tr>)}</tbody>
    </table></div>
    {totals.saveCents > 0 && <p>Regular price {formatMoney(totals.listCents)}. {order.discountName || "Customer"} discount {order.discountPercent}%, −{formatMoney(totals.saveCents)}.</p>}
    <p><strong>Total before tax and delivery: {totals.unpriced === order.lines.length ? "to be quoted" : formatMoney(totals.totalCents)}</strong>{totals.unpriced > 0 && totals.unpriced < order.lines.length && `, not counting ${totals.unpriced} without a price`}</p>
    {order.extras && <p><strong>Also asked us to quote:</strong> {order.extras.join(", ")}</p>}
    <p><strong>{RECEIVE_OPTIONS[order.receive]}</strong>{order.address && `: ${order.address}`}</p>
    <p className={styles.small}>Email to the customer: {confirmation === null ? "Not sent. The customer saw the confirmation on the website" : CONFIRMATIONS[confirmation] || (emailConfigured ? "Waiting to be sent" : "Waiting, because no email service is connected")}</p>
  </section>;
}
