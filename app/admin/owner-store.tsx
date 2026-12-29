"use client";
import { useState } from "react";
import { MAX_HOLD_DAYS, MAX_QUOTE_DAYS, promiseText } from "@/lib/store-settings";
import type { StoreSettings } from "@/lib/store-settings";
import styles from "./workspace.module.css";

/** What the store promises its customers. An empty field shows nothing on the website. */
export default function OwnerStore({ settings, busy, send }: { settings: StoreSettings; busy: boolean; send: (body: StoreSettings) => Promise<boolean> }) {
  const [draft, setDraft] = useState(settings);
  const number = (value: string) => value === "" ? null : Number(value);
  return <section className={styles.panel} aria-label="Store promises"><form className={styles.productIntro} onSubmit={(event) => { event.preventDefault(); void send(draft); }}>
    <h2>What you promise customers</h2>
    <p className={styles.muted}>Leave a field empty and the website says nothing about it. Only promise what your team can keep.</p>
    <div className={styles.storeFields}>
      <label>Send every quote within<span><input type="number" inputMode="numeric" min={1} max={MAX_QUOTE_DAYS} value={draft.quoteDays ?? ""} onChange={(event) => setDraft({ ...draft, quoteDays: number(event.target.value) })} aria-describedby="quote-days-help"/> business days</span><small id="quote-days-help">Monday to Friday. Each request then shows its answer-by date.</small></label>
      <label>Hold the prices in a quote for<span><input type="number" inputMode="numeric" min={1} max={MAX_HOLD_DAYS} value={draft.holdDays ?? ""} onChange={(event) => setDraft({ ...draft, holdDays: number(event.target.value) })}/> days</span></label>
    </div>
    <div className={styles.storeFields}>
      <label>Mobile number customers can text<span><input type="tel" className={styles.storeWide} maxLength={40} value={draft.textNumber ?? ""} onChange={(event) => setDraft({ ...draft, textNumber: event.target.value || null })} aria-describedby="text-number-help" placeholder="(760) 555-0100"/></span><small id="text-number-help">Adds a &quot;Text us&quot; button to every product and the bottom of each page. Only add a phone that someone on your team reads.</small></label>
    </div>
    <p className={styles.storePreview}><strong>Customers read:</strong> {promiseText(draft) || "Nothing yet."}</p>
    <div className={styles.editorActions}><button className={styles.primary} disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
  </form></section>;
}
