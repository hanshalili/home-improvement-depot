"use client";

import { useState } from "react";
import { ColorChoices } from "./owner-colors";
import styles from "./workspace.module.css";

export interface NewProductChoices { collections: { slug: string; name: string }[]; products: { id: string; name: string; categorySlug: string }[] }

/** The few things a product needs to exist. Photos, sizes and prices are added on the next screen. */
export default function OwnerNewProduct({ collections, products, busy, create, close }: NewProductChoices & { busy: boolean; create: (body: unknown) => Promise<boolean>; close: () => void }) {
  const [category, setCategory] = useState(collections[0]?.slug ?? "");
  const [colors, setColors] = useState<string[]>([]);
  const [copySizesFrom, setCopy] = useState("");
  const alike = products.filter((product) => product.categorySlug === category);
  return <form className={styles.editor} aria-label="Add a product" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void create({ category, name: data.get("name"), description: data.get("description"), style: data.get("style"), colors, copySizesFrom });
  }}>
    <div className={styles.editorTop}><h2>Add a product</h2></div>
    <div className={styles.editorText}>
      <label>Collection<select value={category} onChange={(event) => { setCategory(event.target.value); setCopy(""); }}>{collections.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}</select></label>
      <label>Name<input name="name" required minLength={2} maxLength={120} placeholder="Such as Navy Shaker"/></label>
      <label>Description (optional)<textarea name="description" rows={3} maxLength={2000}/></label>
      <label>Style (optional)<input name="style" maxLength={40} placeholder="Such as Shaker"/><span className={styles.muted}>Customers can filter by style, and search finds it.</span></label>
      <ColorChoices value={colors} onChange={setColors}/>
      {alike.length > 0 && <label>Start with the sizes of (optional)<select value={copySizesFrom} onChange={(event) => setCopy(event.target.value)}><option value="">No sizes yet</option>{alike.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select><span className={styles.muted}>Copies that product&apos;s sizes and codes, without prices or stock. Useful for a cabinet line in a new color.</span></label>}
    </div>
    <p className={styles.muted}>After you add it, you can add photos, sizes and prices. Until it has a photo, the shop shows a plain &quot;photo coming&quot; picture.</p>
    <div className={styles.editorActions}>
      <button className={styles.primary} disabled={busy}>{busy ? "Adding…" : "Add product"}</button>
      <button type="button" className={styles.visibility} onClick={close}>Close without adding</button>
    </div>
  </form>;
}
