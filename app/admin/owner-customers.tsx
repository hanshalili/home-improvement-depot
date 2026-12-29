"use client";

import { useState } from "react";
import type { Customer, DiscountLevel } from "@/lib/server/customers";
import styles from "./workspace.module.css";

export interface CustomerData { customers: Customer[]; levels: DiscountLevel[] }
type Send = (path: string, method: string, body: unknown) => Promise<boolean>;

function PercentInput({ value, min, label }: { value?: number; min: number; label: string }) {
  return <><input key={value} name="percent" type="number" inputMode="numeric" min={min} max={90} step={1} required defaultValue={value} aria-label={label} /><span aria-hidden="true">%</span></>;
}

function LevelForm({ level, busy, send }: { level?: DiscountLevel; busy: boolean; send: Send }) {
  return <form className={styles.discount} aria-label={level ? `Level ${level.name}` : "New discount level"} onSubmit={async (event) => {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    if (await send("levels", "PUT", { id: level?.id, name: String(data.get("name")).trim(), percent: Number(data.get("percent")) }) && !level) form.reset();
  }}>
    <input key={level?.name} name="name" className={styles.levelName} required minLength={2} maxLength={40} defaultValue={level?.name} placeholder="New level name" aria-label="Level name" />
    <PercentInput value={level?.percent} min={1} label="Level discount percentage" />
    <button className={styles.visibility} disabled={busy}>{level ? "Save" : "Add level"}</button>
    {level && <><button type="button" className={styles.visibility} disabled={busy || level.customers > 0} onClick={() => void send("levels", "DELETE", { id: level.id })}>Remove</button><span>{level.customers} {level.customers === 1 ? "customer" : "customers"}</span></>}
  </form>;
}

function CustomerDiscount({ customer, levels, busy, send }: { customer: Customer; levels: DiscountLevel[]; busy: boolean; send: Send }) {
  const pending = customer.trade?.status === "pending";
  const [choice, setChoice] = useState(customer.levelId ?? (customer.discountPercent ? "custom" : "regular"));
  return <form className={styles.discount} onSubmit={(event) => {
    event.preventDefault();
    const percent = Number(new FormData(event.currentTarget).get("percent"));
    void send(`customers/${customer.id}`, "PATCH", choice === "custom" ? { discountPercent: percent } : choice === "regular" ? { discountPercent: 0 } : { levelId: choice });
  }}>
    <select value={choice} aria-label={`Discount for ${customer.name}`} onChange={(event) => setChoice(event.target.value)}>
      <option value="regular">Regular price</option>
      {levels.map(({ id, name, percent }) => <option key={id} value={id}>{name}, {percent}%</option>)}
      <option value="custom">Custom percentage</option>
    </select>
    {choice === "custom" && <PercentInput value={customer.levelId ? undefined : customer.discountPercent || undefined} min={1} label={`Custom percentage for ${customer.name}`} />}
    <button className={styles.visibility} disabled={busy || (pending && choice === "regular")} aria-label={pending ? `Approve with this discount: ${customer.name}` : `Save discount for ${customer.name}`}>{pending ? "Approve with this discount" : "Save discount"}</button>
    {pending && <button type="button" className={styles.visibility} disabled={busy} aria-label={`Decline the trade account for ${customer.name}`} onClick={() => void send(`customers/${customer.id}`, "PATCH", { decline: true })}>Decline</button>}
  </form>;
}

export default function OwnerCustomers({ customers, levels, busy, send }: CustomerData & { busy: boolean; send: Send }) {
  return <section className={styles.panel} aria-label="Customer discounts">
    <div className={styles.productIntro}><h2>Discount levels.</h2><p className={styles.muted}>Give a group of customers the same discount. Changing a level changes the price for everyone on it, the next time they open a page.</p>
      <div className={styles.levels}>{levels.map((level) => <LevelForm key={level.id} level={level} busy={busy} send={send} />)}<LevelForm busy={busy} send={send} /></div>
    </div>
    <div className={styles.productIntro}><h2>A price for every customer.</h2><p className={styles.muted}>Choose a level, or a custom percentage for one customer. New accounts start at the regular price. Someone who asks for a trade account is listed first, and setting their discount approves it.</p></div>
    {!customers.length ? <p className={styles.empty}>No customer accounts yet.</p> : <div className={styles.productTable}><table>
      <thead><tr><th scope="col">Customer</th><th scope="col">Email and phone</th><th scope="col">Joined</th><th scope="col">Discount</th></tr></thead>
      <tbody>{customers.map((customer) => <tr key={customer.id}>
        <th scope="row">{customer.name}{customer.trade && <span className={styles.tradeAsk}>{customer.trade.status === "pending" ? "Asks for a trade account: " : customer.trade.status === "approved" ? "Trade account: " : "Trade account declined: "}{[customer.trade.company, customer.trade.kind, customer.trade.phone, customer.trade.license && `License ${customer.trade.license}`].filter(Boolean).join(" · ")}</span>}</th><td>{customer.email}{customer.phone && <><br />{customer.phone}</>}</td><td>{new Date(customer.createdAt).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles" })}</td>
        <td><CustomerDiscount key={`${customer.levelId}:${customer.discountPercent}`} customer={customer} levels={levels} busy={busy} send={send} /></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
