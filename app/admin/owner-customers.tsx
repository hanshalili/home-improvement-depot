"use client";

import type { Customer } from "@/lib/server/customers";
import styles from "./workspace.module.css";

export default function OwnerCustomers({ customers, busy, save }: { customers: Customer[]; busy: string; save: (id: string, discountPercent: number) => void }) {
  return <section className={styles.panel} aria-label="Customer discounts">
    <div className={styles.productIntro}><h2>A price for every customer.</h2><p className={styles.muted}>Set the percentage each customer saves on every item. New accounts start at 0%, the regular price. A change shows the next time the customer opens a page.</p></div>
    {!customers.length ? <p className={styles.empty}>No customer accounts yet.</p> : <div className={styles.productTable}><table>
      <thead><tr><th scope="col">Customer</th><th scope="col">Email</th><th scope="col">Joined</th><th scope="col">Discount</th></tr></thead>
      <tbody>{customers.map((customer) => <tr key={customer.id}>
        <th scope="row">{customer.name}</th><td>{customer.email}</td><td>{new Date(customer.createdAt).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles" })}</td>
        <td><form className={styles.discount} onSubmit={(event) => { event.preventDefault(); save(customer.id, Number(new FormData(event.currentTarget).get("discount"))); }}>
          <input key={customer.discountPercent} name="discount" type="number" inputMode="numeric" min={0} max={90} step={1} required defaultValue={customer.discountPercent} aria-label={`Discount percentage for ${customer.name}`} /><span aria-hidden="true">%</span>
          <button className={styles.visibility} disabled={Boolean(busy)} aria-label={`Save discount for ${customer.name}`}>{busy.endsWith(customer.id) ? "Saving…" : "Save discount"}</button>
        </form></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
