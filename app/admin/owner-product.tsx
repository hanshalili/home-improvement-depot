"use client";

import { useEffect, useRef, useState } from "react";
import type { EditableProduct, ProductRow } from "@/lib/server/products";
import { SHOP_GROUPS } from "@/lib/shop";
import styles from "./workspace.module.css";

const EMPTY: ProductRow = { code: "", option: "", type: "", width: "", length: "", height: "", depth: "", details: "", drawing: "", price: "", stock: "", wait: "", sample: "", show: "" };
const TEXT_COLUMNS: [keyof ProductRow, string, string][] = [["code", "Code", styles.wide], ["option", "Size name", styles.wider]];
const NUMBER_COLUMNS: [keyof ProductRow, string][] = [["width", "Width"], ["length", "Length"], ["height", "Height"], ["depth", "Depth"], ["price", "Price"]];
const PHOTO_EDGE = 1600;
const isShown = (row: ProductRow) => row.show.toLowerCase() !== "no";

/** Makes a photo from a phone small enough for the website. This also removes the place and time saved inside it. */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error("This photo could not be read. Try a JPEG or PNG."); });
  const scale = Math.min(1, PHOTO_EDGE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", .86).split(",")[1];
}

type Save = (body: unknown) => Promise<boolean>;
function Editor({ product, busy, save, close }: { product: EditableProduct; busy: boolean; save: Save; close: () => void }) {
  const [text, setText] = useState({ name: product.name, description: product.description, images: product.images });
  const [published, setPublished] = useState(product.published);
  const [rows, setRows] = useState(() => (product.rows.length ? product.rows : [EMPTY]).map((row, key) => ({ key, row })));
  const [find, setFind] = useState("");
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState("");
  const nextKey = useRef(rows.length);
  const several = rows.length > 1 || Boolean(rows[0]?.row.option);
  const shown = rows.filter(({ row }) => `${row.code} ${row.option} ${row.type}`.toLowerCase().includes(find.trim().toLowerCase()));
  const change = (keys: number[], update: Partial<ProductRow>) => setRows(rows.map((item) => keys.includes(item.key) ? { ...item, row: { ...item.row, ...update } } : item));
  const setImages = (images: string[]) => setText((current) => ({ ...current, images }));
  async function addPhoto(file: File) {
    setAdding(true); setProblem("");
    try {
      const response = await fetch("/api/admin/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: await shrink(file) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setText((current) => ({ ...current, images: [...current.images, result.path] }));
    } catch (error) { setProblem(error instanceof Error && error.message ? error.message : "The photo could not be added. Please try again."); }
    finally { setAdding(false); }
  }
  const field = (key: number, row: ProductRow, name: keyof ProductRow, label: string, extra: object = {}) => <input value={row[name]} maxLength={500} aria-label={`${label} of ${row.option || row.code || product.name}`} onChange={(event) => change([key], { [name]: event.target.value })} {...extra}/>;
  return <form className={styles.editor} aria-label={`Edit ${product.name}`} onSubmit={async (event) => {
    event.preventDefault();
    const filled = rows.map(({ row }) => row).filter((row) => Object.values(row).some(Boolean));
    if (await save({ ...text, published, rows: filled.length || product.rows.length ? (filled.length ? filled : [EMPTY]) : [], listId: product.listId })) close();
  }}>
    <div className={styles.editorTop}><h2>{product.name}</h2><a href={`/products/${product.slug}`} target="_blank" rel="noreferrer">See it in the shop ↗</a></div>
    <div className={styles.editorText}>
      <label>Name<input required minLength={2} maxLength={120} value={text.name} onChange={(event) => setText({ ...text, name: event.target.value })}/></label>
      <label>Description<textarea required rows={3} maxLength={2000} value={text.description} onChange={(event) => setText({ ...text, description: event.target.value })}/></label>
      <label className={styles.check}><input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)}/>Show this product to customers</label>
    </div>
    <fieldset className={styles.photos}><legend>Photos</legend>
      <ul>{text.images.map((image, index) => <li key={image}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a small picture for the store only */}
        <img src={image} alt={`Photo ${index + 1} of ${product.name}`}/>
        <span>{index === 0 ? "Main photo" : <button type="button" onClick={() => setImages([image, ...text.images.filter((other) => other !== image)])}>Make main</button>}
        {text.images.length > 1 && <button type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => setImages(text.images.filter((other) => other !== image))}>Remove</button>}</span>
      </li>)}</ul>
      <label className={styles.addPhoto}>{adding ? "Adding…" : "Add a photo"}<input type="file" accept="image/*" disabled={adding || text.images.length >= 12} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void addPhoto(file); }}/></label>
      {problem && <p role="alert" className={styles.error}>{problem}</p>}
    </fieldset>
    <fieldset className={styles.sizes}><legend>{several ? `Sizes and prices (${rows.length})` : "Price and size"}</legend>
      <p className={styles.muted}>Measurements are in inches. Leave a price empty to show &quot;Request price&quot;. {several ? "Customers see only the sizes marked as sold." : "Add a size only if customers can choose between several."}</p>
      {several && <div className={styles.sizeTools}>
        <label>Find a size<input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Such as wall or 36"/></label>
        <button type="button" className={styles.visibility} onClick={() => change(shown.map(({ key }) => key), { show: "" })}>Mark {find ? `these ${shown.length}` : "all"} as sold</button>
        <button type="button" className={styles.visibility} onClick={() => change(shown.map(({ key }) => key), { show: "no" })}>Hide {find ? `these ${shown.length}` : "all"}</button>
      </div>}
      <div className={styles.sizeTable}><table>
        <thead><tr>{several && <th scope="col">Sold</th>}{TEXT_COLUMNS.map(([name, label]) => (several || name === "code") && <th key={name} scope="col">{label}</th>)}<th scope="col">Type</th>{NUMBER_COLUMNS.map(([name, label]) => <th key={name} scope="col">{label}</th>)}<th scope="col">Stock</th><th scope="col">Usual wait</th><th scope="col">Details</th><th scope="col">Sample</th>{several && <th scope="col"><span className="sr-only">Remove</span></th>}</tr></thead>
        <tbody>{shown.map(({ key, row }) => <tr key={key}>
          {several && <td data-label="Sold"><input type="checkbox" checked={isShown(row)} aria-label={`Sold: ${row.option || row.code || "new size"}`} onChange={(event) => change([key], { show: event.target.checked ? "" : "no" })}/></td>}
          {TEXT_COLUMNS.map(([name, label, width]) => (several || name === "code") && <td key={name} data-label={label}>{field(key, row, name, label, { className: width, required: several })}</td>)}
          <td data-label="Type"><select value={SHOP_GROUPS.find((group) => group.toLowerCase() === row.type.toLowerCase()) ?? ""} aria-label={`Type of ${row.option || row.code || product.name}`} onChange={(event) => change([key], { type: event.target.value })}><option value="">None</option>{SHOP_GROUPS.map((group) => <option key={group}>{group}</option>)}</select></td>
          {NUMBER_COLUMNS.map(([name, label]) => <td key={name} data-label={label}>{field(key, row, name, label, { inputMode: "decimal" })}</td>)}
          <td data-label="Stock"><select value={row.stock.toLowerCase()} aria-label={`Stock of ${row.option || row.code || product.name}`} onChange={(event) => change([key], { stock: event.target.value, ...(event.target.value === "order only" ? {} : { wait: "" }) })}><option value="">Not sure</option><option value="in stock">In stock</option><option value="order only">Order only</option></select></td>
          <td data-label="Usual wait">{field(key, row, "wait", "Usual wait", { disabled: row.stock.toLowerCase() !== "order only", className: styles.wide, placeholder: "2 to 3 weeks" })}</td>
          <td data-label="Details" data-wide>{field(key, row, "details", "Details", { className: styles.wider })}</td>
          <td data-label="Sample"><input type="checkbox" checked={row.sample.toLowerCase() === "yes"} aria-label={`Sample: ${row.option || row.code || product.name}`} onChange={(event) => change([key], { sample: event.target.checked ? "yes" : "" })}/></td>
          {several && <td><button type="button" aria-label={`Remove ${row.option || row.code || "new size"}`} onClick={() => setRows(rows.filter((item) => item.key !== key))}>Remove</button></td>}
        </tr>)}</tbody>
      </table></div>
      <button type="button" className={styles.visibility} onClick={() => { setFind(""); setRows([...rows, { key: nextKey.current++, row: { ...EMPTY, type: rows.at(-1)?.row.type ?? "" } }]); }}>Add a size</button>
    </fieldset>
    <div className={styles.editorActions}>
      <button className={styles.primary} disabled={busy || adding}>{busy ? "Saving…" : "Save product"}</button>
      <button type="button" className={styles.visibility} onClick={close}>Close without saving</button>
      {JSON.stringify(text) !== JSON.stringify(product.original) && <button type="button" className={styles.visibility} onClick={() => setText(product.original)}>Use the original name, text and photos</button>}
    </div>
  </form>;
}

export default function OwnerProduct({ id, busy, save, close }: { id: string; busy: boolean; save: Save; close: () => void }) {
  const [product, setProduct] = useState<EditableProduct | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/products/${encodeURIComponent(id)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error); setProduct(result.product); })
      .catch((problem) => { if (!controller.signal.aborted) setError(problem instanceof Error && problem.message ? problem.message : "The product could not be opened."); });
    return () => controller.abort();
  }, [id]);
  if (error) return <div className={styles.editor}><p role="alert" className={styles.error}>{error}</p><button type="button" className={styles.visibility} onClick={close}>Back to all products</button></div>;
  if (!product) return <p className={styles.loading} role="status">Opening the product…</p>;
  return <Editor product={product} busy={busy} save={save} close={close}/>;
}
