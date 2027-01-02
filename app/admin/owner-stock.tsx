"use client";
import { useState } from "react";
import type { StockBoard, StockLine } from "@/lib/server/stock";
import styles from "./workspace.module.css";

const FRESH_DAYS = 14;
const day = (time: number) => new Date(time).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" });
interface Change { status: "in stock" | "order only" | "out of stock" | "" | "same"; wait: string; codes: string }
const shownAs = ({ status }: StockLine) => status === "in-stock" ? "in stock" : status === "order-only" ? "order only" : status === "out-of-stock" ? "out of stock" : status === "mixed" ? "mixed" : "";

/** One short line for each product, so the whole store can be checked in a few minutes. */
export default function OwnerStock({ board, busy, send }: { board: StockBoard; busy: boolean; send: (body: unknown) => Promise<boolean> }) {
  const [changes, setChanges] = useState<Record<string, Change>>({});
  const [find, setFind] = useState("");
  const [due, setDue] = useState(false);
  // Decided once, when the page opens.
  const [limit] = useState(() => Date.now() - FRESH_DAYS * 24 * 60 * 60 * 1000);
  const isDue = ({ checkedAt }: StockLine) => !checkedAt || checkedAt < limit;
  const lines = board.lines.filter((line) => `${line.name} ${line.category}`.toLowerCase().includes(find.trim().toLowerCase()) && (!due || isDue(line) || changes[line.id]));
  const set = (id: string, next: Change | null) => setChanges((now) => { const rest = { ...now }; delete rest[id]; return next ? { ...rest, [id]: next } : rest; });
  const count = Object.keys(changes).length;
  const known = lines.filter((line) => line.status !== "unknown" && !changes[line.id]);
  return <section className={styles.panel} aria-label="Stock">
    <div className={styles.productIntro}><h2>Stock and wait times</h2><p className={styles.muted}>Customers see this beside every product, with the day you last checked it. Leave a product on &quot;Not sure&quot; and the shop says &quot;Ask about availability&quot;.</p>
    <div className={styles.sizeTools}>
      <label>Find a product<input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Such as white shaker or sinks"/></label>
      <label className={styles.stockDue}><input type="checkbox" checked={due} onChange={(event) => setDue(event.target.checked)}/>Only show what was not checked in the last {FRESH_DAYS} days ({board.lines.filter(isDue).length})</label>
    </div>
    <ul className={styles.stockList}>{lines.map((line) => {
      const change = changes[line.id], current = shownAs(line), status = !change || change.status === "same" ? current : change.status;
      const edit = (next: Partial<Change>) => set(line.id, { status: (status === "mixed" ? "" : status), wait: line.wait, codes: "", ...(change?.status === "same" ? {} : change), ...next });
      return <li key={line.id} data-changed={Boolean(change)}>
        <div><strong>{line.name}</strong><span className={styles.small}>{line.sizes ? `${line.sizes} sizes · ` : ""}{line.summary ? `${line.summary} · ` : ""}{line.checkedAt ? `Checked ${day(line.checkedAt)}` : "Never checked"}</span></div>
        <label>Stock<select aria-label={`Stock of ${line.name}`} value={status} onChange={(event) => { const next = event.target.value as Change["status"] | "mixed"; if (next === "mixed") set(line.id, null); else edit({ status: next, ...(next === "order only" ? {} : { wait: "" }) }); }}>{current === "mixed" && <option value="mixed">Different by size</option>}<option value="">Not sure</option><option value="in stock">In stock</option><option value="order only">Order only</option><option value="out of stock">Out of stock</option></select></label>
        {status === "order only" && <label>Usual wait<input aria-label={`Usual wait for ${line.name}`} value={change && change.status !== "same" ? change.wait : line.wait} maxLength={60} placeholder="2 to 3 weeks" onChange={(event) => edit({ wait: event.target.value })}/></label>}
        {line.sizes > 0 && change && change.status !== "same" && <label>Only these codes<input aria-label={`Only these codes of ${line.name}`} value={change.codes} maxLength={4000} placeholder="All sizes, or B36, W3030" onChange={(event) => edit({ codes: event.target.value })}/></label>}
        {!change && line.status !== "unknown" && <button type="button" className={styles.visibility} aria-label={`${line.name} is still right`} onClick={() => set(line.id, { status: "same", wait: "", codes: "" })}>Still right</button>}
        {change && <button type="button" className={styles.visibility} aria-label={`Undo the change to ${line.name}`} onClick={() => set(line.id, null)}>{change.status === "same" ? "Checked ✓" : "Undo"}</button>}
      </li>;
    })}</ul>
    {!lines.length && <p className={styles.empty}>{due ? "Everything here was checked recently." : "No products match your search."}</p>}
    <div className={`${styles.editorActions} ${styles.stockSave}`}>
      <button type="button" className={styles.primary} disabled={busy || !count} onClick={async () => { if (await send({ listId: board.listId, changes: Object.entries(changes).map(([id, change]) => ({ id, ...change })) })) setChanges({}); }}>{busy ? "Saving…" : count ? `Save ${count} ${count === 1 ? "product" : "products"}` : "Nothing to save yet"}</button>
      {known.length > 1 && <button type="button" className={styles.visibility} onClick={() => setChanges((now) => ({ ...now, ...Object.fromEntries(known.map(({ id }) => [id, { status: "same" as const, wait: "", codes: "" }])) }))}>These {known.length} are all still right</button>}
    </div>
    </div>
  </section>;
}
