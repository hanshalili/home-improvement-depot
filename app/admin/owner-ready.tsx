"use client";
import { useState } from "react";
import { readyMessage, textNumber } from "@/lib/ready";
import type { ReadyNotice } from "@/lib/ready";
import styles from "./workspace.module.css";

type Send = (method: string, body?: ReadyNotice) => Promise<boolean>;
const LABELS = { pickup: "Ready for pickup", delivery: "Delivery" } as const;

/** The store picks the day and time, then sends the prepared message from its own phone or email. Nothing goes out by itself. */
export default function OwnerReady({ reference, email, phone, saved, receive, busy, send }: { reference: string; email: string; phone?: string; saved: ReadyNotice | null; receive?: ReadyNotice["kind"]; busy: boolean; send: Send }) {
  const [draft, setDraft] = useState<ReadyNotice>(saved ?? { kind: receive ?? "pickup", day: "", from: "", to: "" });
  const [copied, setCopied] = useState(false);
  const change = (next: Partial<ReadyNotice>) => { setCopied(false); setDraft({ ...draft, ...next }); };
  const message = saved && readyMessage(reference, saved), number = textNumber(phone);
  const unsaved = JSON.stringify(draft) !== JSON.stringify(saved);
  return <section aria-label="Pickup or delivery time" className={styles.ready}>
    <h3>Pickup or delivery time</h3>
    <form onSubmit={(event) => { event.preventDefault(); void send("PUT", draft); }}>
      <label>What<select value={draft.kind} onChange={(event) => change({ kind: event.target.value as ReadyNotice["kind"] })}>{Object.entries(LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Day<input type="date" required value={draft.day} onChange={(event) => change({ day: event.target.value })}/></label>
      <label>From<input type="time" required value={draft.from} onChange={(event) => change({ from: event.target.value })}/></label>
      <label>To<input type="time" required value={draft.to} onChange={(event) => change({ to: event.target.value })}/></label>
      <button className={styles.visibility} disabled={busy || !unsaved}>{saved ? "Change" : "Save"}</button>
      {saved && <button type="button" className={styles.visibility} disabled={busy} onClick={() => void send("DELETE")}>Remove</button>}
    </form>
    {message && !unsaved && <>
      <p className={styles.message}>{message}</p>
      <div className={styles.readyActions}>
        {number && <a className={styles.visibility} href={`sms:${number}?&body=${encodeURIComponent(message)}`}>Text the customer</a>}
        <a className={styles.visibility} href={`mailto:${email}?subject=${encodeURIComponent(`Your order ${reference}`)}&body=${encodeURIComponent(message)}`}>Email the customer</a>
        <button type="button" className={styles.visibility} onClick={async () => { try { await navigator.clipboard.writeText(message); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied ✓" : "Copy the message"}</button>
      </div>
      <p className={styles.small}>The buttons open your own messages or email with the words filled in. Nothing is sent until you press send there.{!number && " This customer gave no mobile number, so there is no text button."}</p>
    </>}
  </section>;
}
