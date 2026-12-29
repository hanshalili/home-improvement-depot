"use client";
import { useState } from "react";
import { LINK_SITES, MAX_HOLD_DAYS, MAX_QUOTE_DAYS, promiseText } from "@/lib/store-settings";
import type { StoreSettings } from "@/lib/store-settings";
import styles from "./workspace.module.css";

const NAMES: Partial<Record<keyof StoreSettings, string>> = { quoteDays: "How fast you send a quote", holdDays: "How long quote prices are held", textNumber: "Mobile number customers can text", hours: "Store hours", delivery: "Delivery", returns: "Returns", reviewUrl: "Google review link", instagramUrl: "Instagram page", facebookUrl: "Facebook page", yelpUrl: "Yelp page", flooringUnit: "How flooring is sold", countertopUnit: "How countertops are sold" };

/** What the store promises its customers. An empty field shows nothing on the website. */
export default function OwnerStore({ settings, busy, send }: { settings: StoreSettings; busy: boolean; send: (body: StoreSettings) => Promise<boolean> }) {
  const [draft, setDraft] = useState(settings);
  const number = (value: string) => value === "" ? null : Number(value);
  const missing = (Object.keys(NAMES) as (keyof StoreSettings)[]).filter((key) => !settings[key]).map((key) => NAMES[key]!);
  const text = (key: "hours" | "delivery" | "returns" | "reviewUrl" | "instagramUrl" | "facebookUrl" | "yelpUrl" | "flooringUnit" | "countertopUnit") => ({ value: draft[key] ?? "", onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value || null }) });
  return <section className={styles.panel} aria-label="Store promises"><form className={styles.productIntro} onSubmit={(event) => { event.preventDefault(); void send(draft); }}>
    <h2>What you promise customers</h2>
    <p className={styles.muted}>Leave a field empty and the website says nothing about it. Only promise what your team can keep.</p>
    {missing.length > 0 && <div className={styles.changes} role="region" aria-label="Still missing"><h3>Still missing ({missing.length})</h3><p className={styles.muted}>Until each one is filled in below, customers see nothing about it. You and your team see a labelled example in its place on the website, so you can check where it will go. Prices and trade prices are filled in under Price list and Customers.</p><ul>{missing.map((name) => <li key={name}>{name}</li>)}</ul></div>}
    <div className={styles.storeFields}>
      <label>Send every quote within<span><input type="number" inputMode="numeric" min={1} max={MAX_QUOTE_DAYS} value={draft.quoteDays ?? ""} onChange={(event) => setDraft({ ...draft, quoteDays: number(event.target.value) })} aria-describedby="quote-days-help"/> business days</span><small id="quote-days-help">Monday to Friday. Each request then shows its answer-by date.</small></label>
      <label>Hold the prices in a quote for<span><input type="number" inputMode="numeric" min={1} max={MAX_HOLD_DAYS} value={draft.holdDays ?? ""} onChange={(event) => setDraft({ ...draft, holdDays: number(event.target.value) })}/> days</span></label>
    </div>
    <div className={styles.storeFields}>
      <label>Mobile number customers can text<span><input type="tel" className={styles.storeWide} maxLength={40} value={draft.textNumber ?? ""} onChange={(event) => setDraft({ ...draft, textNumber: event.target.value || null })} aria-describedby="text-number-help" placeholder="(760) 555-0100"/></span><small id="text-number-help">Adds a &quot;Text us&quot; button to every product and the bottom of each page. Only add a phone that someone on your team reads.</small></label>
    </div>
    <p className={styles.storePreview}><strong>Customers read:</strong> {promiseText(draft) || "Nothing yet."}</p>
    <h2>What customers ask first</h2>
    <p className={styles.muted}>Each one appears on the website only after you fill it in. Write it the way you would say it at the counter.</p>
    <div className={styles.storeText}>
      <label>Store hours<textarea rows={3} maxLength={400} placeholder={"Monday to Friday: 8 AM to 5 PM\nSaturday: 9 AM to 2 PM\nSunday: closed"} {...text("hours")}/><small>One line for each day or group of days. Shown on the visit page and at the bottom of every page.</small></label>
      <label>Delivery<textarea rows={4} maxLength={1500} placeholder="Where you deliver, what it costs and how long it takes." {...text("delivery")}/></label>
      <label>Returns<textarea rows={4} maxLength={1500} placeholder="What can be returned, within how many days, and what cannot." {...text("returns")}/><small>Delivery and returns get their own page, linked at the bottom of every page.</small></label>
    </div>
    <h2>Reviews and social pages</h2>
    <p className={styles.muted}>Paste each link from your own account. A link shows on the website only after you fill it in, and only an address on that service is accepted. Everyone is asked for a review the same way, with nothing offered in return. An empty field goes back to the link the store started with.</p>
    <div className={styles.storeText}>
      {(Object.keys(LINK_SITES) as (keyof typeof LINK_SITES)[]).map((key) => <label key={key}>{key === "reviewUrl" ? "Google review link" : `${LINK_SITES[key].name} page`}<input type="url" inputMode="url" maxLength={300} placeholder={`https://${LINK_SITES[key].hosts[0]}/…`} {...text(key)}/>{key === "reviewUrl" && <small>In your Google Business Profile, choose &quot;Ask for reviews&quot; and copy the link. It adds &quot;Leave us a Google review&quot; to the website.</small>}</label>)}
    </div>
    <h2>How flooring and countertops are sold</h2>
    <p className={styles.muted}>One word for what a quantity of 1 means, such as box, plank, square foot or slab. Empty shows nothing.</p>
    <div className={styles.storeFields}>
      <label>Flooring is sold by the<span><input className={styles.storeWide} maxLength={20} placeholder="box" {...text("flooringUnit")}/></span></label>
      <label>Countertops are sold by the<span><input className={styles.storeWide} maxLength={20} placeholder="slab" {...text("countertopUnit")}/></span></label>
    </div>
    <div className={styles.editorActions}><button className={styles.primary} disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
  </form></section>;
}
