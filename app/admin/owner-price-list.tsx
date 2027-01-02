"use client";

import { useRef, useState } from "react";
import type { PriceListChanges, PriceListSummary } from "@/lib/server/price-list";
import styles from "./workspace.module.css";

const COLUMNS = [
  ["product", "The website's name for the product. Do not change it."],
  ["code", "Your product code. Needed for each size."],
  ["option", "The size name customers choose. Add one row for each size."],
  ["type", "For cabinets: Base, Wall, Tall or Vanity."],
  ["width, length, height, depth", "Inches, for any product. Customers can filter by them."],
  ["details", "Short facts, separated by a semicolon."],
  ["drawing", "For cabinets: what the front looks like, such as drawer:1 door:2."],
  ["price", "List price, such as 189.00. Empty shows \"Request price\"."],
  ["stock", "in stock, order only, out of stock, or empty if you are not sure."],
  ["wait", "For order only: the usual wait, such as 2 to 3 weeks."],
  ["sample", "yes marks a row as made up for testing. Clear it once the row is real."],
  ["show", "no keeps a size hidden from customers until you sell it. Empty shows it."],
  ["deal", "A percentage off for everyone, such as 15. The list price is shown crossed out. Empty means no deal."],
];

const LONGEST = 40;
function ChangeList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <><h4>{title} ({items.length})</h4><ul>{items.slice(0, LONGEST).map((item) => <li key={item}>{item}</li>)}{items.length > LONGEST && <li>and {items.length - LONGEST} more</li>}</ul></>;
}

const pacific = (time: number) => new Date(time).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
type Send = (method: string, body: unknown) => Promise<boolean>;
export default function OwnerPriceList({ summary, busy, send }: { summary: PriceListSummary; busy: boolean; send: Send }) {
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<{ csv: string; listId: string; changes: PriceListChanges } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const reset = () => { form.current?.reset(); setFile(null); setChecked(null); };
  async function check() {
    if (!file) return;
    setChecking(true); setError(""); setChecked(null);
    try {
      const csv = await file.text(), { listId } = summary;
      const response = await fetch("/api/admin/price-list", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv, listId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setChecked({ csv, listId, changes: result.changes });
    } catch (problem) { setError(problem instanceof Error && problem.message ? problem.message : "The file could not be checked. Please try again."); }
    finally { setChecking(false); }
  }
  const nothing = checked && !checked.changes.added.length && !checked.changes.removed.length && !checked.changes.changed.length;
  const [current, ...older] = summary.copies;
  return <section className={styles.panel} aria-label="Price list">
    <div className={styles.productIntro}>
      <h2>One spreadsheet for the whole shop.</h2>
      <p className={styles.muted}>Codes, sizes, prices, stock and wait times all come from this list. Download it, change it in Excel or Google Sheets, save it as a CSV file, and choose it here. You see what will change before anything does, and a file with a mistake is refused.</p>
      <p><strong>{summary.rows} products and sizes.</strong> {summary.withoutPrice} have no price, {summary.withoutStock} have no stock status, {summary.withoutCode} have no code, {summary.withoutSize} have no size{summary.samples > 0 && `, and ${summary.samples} are samples`}. {current.savedAt ? `Last changed ${pacific(current.savedAt)}.` : "This is the starting list."}</p>
      <div className={styles.priceActions}>
        <a className={styles.visibility} href="/api/admin/price-list" download="price-list.csv">Download the price list</a>
        <form ref={form} onSubmit={(event) => { event.preventDefault(); void check(); }}>
          <label>New price list (CSV)<input type="file" accept=".csv,text/csv" required onChange={(event) => { setFile(event.target.files?.[0] ?? null); setChecked(null); setError(""); }} /></label>
          <button className={styles.visibility} disabled={busy || checking || !file}>{checking ? "Checking…" : "See what will change"}</button>
        </form>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {checked && <div className={styles.changes} role="region" aria-label="What will change">
        <h3>{nothing ? "This file matches the list you have." : "Nothing has changed yet. This file will:"}</h3>
        <ChangeList title="Change" items={checked.changes.changed.map(({ name, changes }) => `${name}: ${changes.join(", ")}`)}/>
        <ChangeList title="Add" items={checked.changes.added}/>
        <ChangeList title="Remove" items={checked.changes.removed}/>
        <div className={styles.editorActions}>{!nothing && <button type="button" className={styles.primary} disabled={busy} onClick={async () => { if (await send("PUT", { csv: checked.csv, listId: checked.listId })) reset(); }}>{busy ? "Saving…" : "Make these changes"}</button>}<button type="button" className={styles.visibility} onClick={reset}>{nothing ? "Close" : "Cancel"}</button></div>
      </div>}
    </div>
    {summary.hidden > 0 && <div className={styles.productIntro}>
      <h2>{summary.hidden} hidden sizes.</h2>
      <p className={styles.muted}>Customers cannot see these until you mark them as sold, under Products or with an empty &quot;show&quot; column in the spreadsheet.</p>
      <div className={styles.priceActions}><button type="button" className={styles.visibility} disabled={busy} onClick={() => void send("PATCH", { showHidden: !summary.showHidden })}>{summary.showHidden ? "Stop showing them in this preview" : "Show them in this preview"}</button></div>
    </div>}
    <div className={styles.productIntro}>
      <h2>Undo.</h2>
      <p className={styles.muted}>Every change to the list is saved here. Going back never deletes the list you have now. Names, descriptions and photos are not part of these copies.</p>
      <ul className={styles.copies} aria-label="Saved copies"><li><span><strong>In use now</strong>{current.note}{current.savedAt && `, ${pacific(current.savedAt)}`}</span></li>{older.map(({ id, note, savedAt }) => <li key={id}><span>{note}{savedAt && `, ${pacific(savedAt)}`}</span><button type="button" className={styles.visibility} disabled={busy} aria-label={`Go back to: ${note}${savedAt ? `, ${pacific(savedAt)}` : ""}`} onClick={() => void send("PATCH", { restore: id, listId: summary.listId })}>Go back to this</button></li>)}</ul>
    </div>
    <div className={styles.productTable} role="region" aria-label="Columns in the spreadsheet" tabIndex={0}><table><thead><tr><th scope="col">Column</th><th scope="col">What to put in it</th></tr></thead><tbody>{COLUMNS.map(([name, help]) => <tr key={name}><th scope="row">{name}</th><td>{help}</td></tr>)}</tbody></table></div>
  </section>;
}
