"use client";

import { useRef, useState } from "react";
import type { PriceListChanges } from "@/lib/server/price-list";
import type { SheetUndo } from "@/lib/server/products";
import styles from "./workspace.module.css";

const COLUMNS = [
  ["product", "The website's name for the product. Leave it empty on a new row to add a product. Do not change it on the others."],
  ["collection", "Cabinets, Countertops, Flooring, Handles & Hardware, Fixtures or Outdoor Living."],
  ["name", "The name customers see."],
  ["description", "A sentence or two. It can be empty."],
  ["style", "Such as Shaker. It can be empty."],
  ["colors", "The colors it comes in, separated by commas, such as White, Gray."],
  ["show", "no hides the product from customers. Empty shows it."],
];
const EXAMPLE = "product,collection,name,description,style,colors,show\n,Cabinets,Navy Shaker,A deep navy shaker door.,Shaker,Blue,\n,Countertops,Calacatta Gold,,,\"White, Gold\",no";
const LONGEST = 40;
function ChangeList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <><h4>{title} ({items.length})</h4><ul>{items.slice(0, LONGEST).map((item) => <li key={item}>{item}</li>)}{items.length > LONGEST && <li>and {items.length - LONGEST} more</li>}</ul></>;
}
const pacific = (time: number) => new Date(time).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });

/** Many products at once from a spreadsheet: checked first, shown before saving, and undone with one press. */
export default function OwnerProductSheet({ undo, busy, send }: { undo: SheetUndo | null; busy: boolean; send: (method: string, body?: unknown) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<{ csv: string; changes: PriceListChanges } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const reset = () => { form.current?.reset(); setFile(null); setChecked(null); };
  async function check() {
    if (!file) return;
    setChecking(true); setError(""); setChecked(null);
    try {
      const csv = await file.text();
      const response = await fetch("/api/admin/products/sheet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setChecked({ csv, changes: result.changes });
    } catch (problem) { setError(problem instanceof Error && problem.message ? problem.message : "The file could not be checked. Please try again."); }
    finally { setChecking(false); }
  }
  const nothing = checked && !checked.changes.added.length && !checked.changes.changed.length;
  return <details className={styles.sheet}>
    <summary>Add or change many products at once</summary>
    <p className={styles.muted}>Download the product list, change it in Excel or Google Sheets, save it as a CSV file, and choose it here. Add a row with an empty first cell for each new product. You see what will change before anything does, and a file with a mistake is refused. Sizes, codes and prices are in the price list, and photos are added on each product.</p>
    <div className={styles.priceActions}>
      <a className={styles.visibility} href="/api/admin/products/sheet" download="products.csv">Download the product list</a>
      <a className={styles.visibility} href={`data:text/csv;charset=utf-8,${encodeURIComponent(EXAMPLE)}`} download="products-example.csv">Download an example</a>
      <form ref={form} onSubmit={(event) => { event.preventDefault(); void check(); }}>
        <label>Product list (CSV)<input type="file" accept=".csv,text/csv" required onChange={(event) => { setFile(event.target.files?.[0] ?? null); setChecked(null); setError(""); }}/></label>
        <button className={styles.visibility} disabled={busy || checking || !file}>{checking ? "Checking…" : "See what will change"}</button>
      </form>
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {checked && <div className={styles.changes} role="region" aria-label="What will change">
      <h3>{nothing ? "This file matches the products you have." : "Nothing has changed yet. This file will:"}</h3>
      <ChangeList title="Add" items={checked.changes.added}/>
      <ChangeList title="Change" items={checked.changes.changed.map(({ name, changes }) => `${name}: ${changes.join(", ")}`)}/>
      <div className={styles.editorActions}>{!nothing && <button type="button" className={styles.primary} disabled={busy} onClick={async () => { if (await send("PUT", { csv: checked.csv })) reset(); }}>{busy ? "Saving…" : "Make these changes"}</button>}<button type="button" className={styles.visibility} onClick={reset}>{nothing ? "Close" : "Cancel"}</button></div>
    </div>}
    {undo && <p>Last upload: {undo.note}, {pacific(undo.savedAt)}. <button type="button" className={styles.visibility} disabled={busy} onClick={() => void send("DELETE")}>Undo this upload</button> <span className={styles.muted}>Undo removes the products it added and puts names, descriptions, styles, colors and visibility back as they were just before it.</span></p>}
    <div className={styles.productTable} role="region" aria-label="Columns in the spreadsheet" tabIndex={0}><table><thead><tr><th scope="col">Column</th><th scope="col">What to put in it</th></tr></thead><tbody>{COLUMNS.map(([name, help]) => <tr key={name}><th scope="row">{name}</th><td>{help}</td></tr>)}</tbody></table></div>
  </details>;
}
