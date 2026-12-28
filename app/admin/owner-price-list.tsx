"use client";

import { useState } from "react";
import type { PriceListSummary } from "@/lib/server/price-list";
import styles from "./workspace.module.css";

const COLUMNS = [
  ["product", "The website's name for the product. Do not change it."],
  ["code", "Your product code. Needed for each size."],
  ["option", "The size name customers choose. Add one row for each size."],
  ["type", "For cabinets: Base, Wall or Tall."],
  ["width, length, height, depth", "Inches, for any product. Customers can filter by them."],
  ["details", "Short facts, separated by a semicolon."],
  ["drawing", "For cabinets: what the front looks like, such as drawer:1 door:2."],
  ["price", "Regular price, such as 189.00. Empty shows \"Request price\"."],
  ["stock", "in stock, order only, or empty if you are not sure."],
  ["wait", "For order only: the usual wait, such as 2 to 3 weeks."],
  ["sample", "yes marks a row as made up for testing. Clear it once the row is real."],
];

export default function OwnerPriceList({ summary, busy, save }: { summary: PriceListSummary; busy: boolean; save: (csv: string) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null);
  return <section className={styles.panel} aria-label="Price list">
    <div className={styles.productIntro}>
      <h2>One spreadsheet for the whole shop.</h2>
      <p className={styles.muted}>Codes, sizes, prices, stock and wait times all come from this list. Download it, change it in Excel or Google Sheets, save it as a CSV file, and upload it here. The shop changes right away, and a file with a mistake is refused without changing anything.</p>
      <p><strong>{summary.rows} products and sizes.</strong> {summary.withoutPrice} have no price, {summary.withoutStock} have no stock status, {summary.withoutCode} have no code, {summary.withoutSize} have no size{summary.samples > 0 && `, and ${summary.samples} are samples`}. {summary.savedAt ? `Last uploaded ${new Date(summary.savedAt).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}.` : "This is the starting list."}</p>
      <div className={styles.priceActions}>
        <a className={styles.visibility} href="/api/admin/price-list" download="price-list.csv">Download the price list</a>
        <form onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; if (file && await save(await file.text())) { form.reset(); setFile(null); } }}>
          <label>New price list (CSV)<input type="file" accept=".csv,text/csv" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          <button className={styles.visibility} disabled={busy || !file}>{busy ? "Checking…" : "Upload price list"}</button>
        </form>
      </div>
    </div>
    <div className={styles.productTable}><table><thead><tr><th scope="col">Column</th><th scope="col">What to put in it</th></tr></thead><tbody>{COLUMNS.map(([name, help]) => <tr key={name}><th scope="row">{name}</th><td>{help}</td></tr>)}</tbody></table></div>
  </section>;
}
