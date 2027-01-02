'use client';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ColorChoices } from '@/app/admin/owner-colors';
import type { EditableProduct, ProductRow } from '@/lib/server/products';
import type { OwnerViewData } from '@/lib/types';
import { CloseIcon } from './icons';
import { MAX_PHOTOS, usePhotoUpload } from './owner-photos';
import type { Target } from './owner-view';
import styles from './owner-view.module.css';

type Call = (url: string, method?: string, body?: unknown) => Promise<unknown>;
type Saved = (text: string, before?: EditableProduct, after?: EditableProduct) => void;
interface Props { target: Target | 'new' | 'hidden'; data: OwnerViewData; category?: string; call: Call; open: (target: Target) => void; close: () => void; saved: Saved }
interface Line { key: number; row: ProductRow }

const EMPTY: ProductRow = { code: '', option: '', type: '', width: '', length: '', height: '', depth: '', details: '', drawing: '', price: '', stock: '', wait: '', sample: '', show: '', deal: '' };
const MEASUREMENTS = [['width', 'Width'], ['length', 'Length'], ['height', 'Height'], ['depth', 'Depth']] as const;
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'That did not work. Please try again.';
const isEmpty = (row: ProductRow) => !Object.values(row).some(Boolean);
const lower = (text: string) => text.trim().toLowerCase();

/** Says what to fix in the owner's words, before anything is sent. */
function mistakeIn(rows: ProductRow[], several: boolean): string {
  const codes = new Set<string>();
  for (const row of rows) {
    const name = row.option || row.code || 'this product';
    if (row.price && !/^\$?(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(row.price.trim())) return `The price of ${name} should look like 189 or 189.00.`;
    if (row.deal && !/^([1-9]|[1-8]\d|90)%?$/.test(row.deal.trim())) return `The deal of ${name} should be a whole number from 1 to 90, such as 15.`;
    if (row.deal && !row.price.trim()) return `${name} has a deal, so it needs a price too.`;
    if (several && !row.option.trim()) return 'Give every size a name, such as 36 x 80.';
    if (several && !row.code.trim()) return `Give ${name} a code. Any short code you use is fine, such as B36.`;
    if (row.code && codes.has(lower(row.code))) return `Two sizes have the code ${row.code}. Each size needs its own.`;
    codes.add(lower(row.code));
  }
  return '';
}

function PriceAndStock({ row, name, change }: { row: ProductRow; name: string; change: (update: Partial<ProductRow>) => void }) {
  // A price or stock the owner sets is real, so it is no longer a sample.
  return <div className={styles.pair}>
    <label>Price ($)<input inputMode="decimal" value={row.price} maxLength={20} placeholder="Ask for price" aria-label={`Price of ${name}`} onChange={(event) => change({ price: event.target.value, sample: '' })}/></label>
    <label>Stock<select value={lower(row.stock)} aria-label={`Stock of ${name}`} onChange={(event) => change({ stock: event.target.value, sample: '', ...(event.target.value === 'order only' ? {} : { wait: '' }) })}><option value="">Not sure</option><option value="in stock">In stock</option><option value="order only">Order only</option><option value="out of stock">Out of stock</option></select></label>
    <label>Deal, % off for everyone (optional)<input inputMode="numeric" value={row.deal} maxLength={4} placeholder="Such as 15" aria-label={`Deal of ${name}`} onChange={(event) => change({ deal: event.target.value, sample: '' })}/></label>
    {lower(row.stock) === 'order only' && <label>Usual wait (optional)<input value={row.wait} maxLength={60} placeholder="2 to 3 weeks" aria-label={`Usual wait for ${name}`} onChange={(event) => change({ wait: event.target.value })}/></label>}
  </div>;
}
function Measurements({ row, name, change }: { row: ProductRow; name: string; change: (update: Partial<ProductRow>) => void }) {
  return <div className={styles.measures}>{MEASUREMENTS.map(([field, label]) => <label key={field}>{label}<input inputMode="decimal" value={row[field]} maxLength={20} aria-label={`${label} of ${name} in inches`} onChange={(event) => change({ [field]: event.target.value })}/></label>)}</div>;
}

function EditForm({ product, size, call, saved, close, changed }: { product: EditableProduct; size?: string; call: Call; saved: Saved; close: () => void; changed: (yes: boolean) => void }) {
  const [text, setText] = useState({ name: product.name, description: product.description, published: product.published, colors: product.colors });
  const [images, setImages] = useState(product.images);
  const [lines, setLines] = useState<Line[]>(() => (product.rows.length ? product.rows : [EMPTY]).map((row, key) => ({ key, row })));
  const [several, setSeveral] = useState(product.rows.length > 1 || Boolean(product.rows[0]?.option));
  const [find, setFind] = useState(size ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { adding, problem: photoProblem, upload } = usePhotoUpload();
  const nextKey = useRef(lines.length);
  const shown = lines.filter(({ row }) => !find.trim() || lower(`${row.code} ${row.option} ${row.type}`).includes(lower(find)));
  const edit = (update: Partial<typeof text>) => { changed(true); setText({ ...text, ...update }); };
  const change = (keys: number[], update: Partial<ProductRow>) => { changed(true); setLines(lines.map((line) => keys.includes(line.key) ? { ...line, row: { ...line.row, ...update } } : line)); };
  const photos = (update: (now: string[]) => string[]) => { changed(true); setImages(update); };
  function addSize() {
    changed(true); setFind('');
    const line = { key: nextKey.current++, row: { ...EMPTY, type: lines.at(-1)?.row.type ?? '' } };
    setLines(!several && isEmpty(lines[0].row) ? [line] : [...lines, line]);
    setSeveral(true);
    setTimeout(() => document.getElementById(`size-name-${line.key}`)?.focus());
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    const rows = lines.map(({ row }) => row).filter((row) => !isEmpty(row));
    const mistake = mistakeIn(rows, several);
    if (mistake) return setProblem(mistake);
    setBusy(true); setProblem('');
    try {
      const result = await call(`/api/admin/products/${encodeURIComponent(product.id)}`, 'PUT', { ...text, images, style: product.style, rows: rows.length || !product.rows.length ? rows : [EMPTY], listId: product.listId }) as { message: string; product: EditableProduct };
      saved(result.message, product, result.product);
      close();
    } catch (error) { setProblem(messageOf(error).replace(/Row \d+ /g, 'One of the sizes ')); setBusy(false); }
  }
  return <form className={styles.form} aria-label={`Edit ${product.name}`} onSubmit={(event) => void save(event)}>
    <div className={styles.body}>
      <fieldset><legend>Photos</legend>
        <ul className={styles.photos}>{images.map((image, index) => <li key={image}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small picture for the store only */}
          <img src={image} alt={`Photo ${index + 1} of ${product.name}`}/>
          <span>{index === 0 && images.length > 1 && <strong>Main photo</strong>}
            <label className={styles.file}>Replace<input type="file" accept="image/*" disabled={adding} aria-label={`Replace photo ${index + 1}`} onChange={(event) => { const files = [...event.target.files ?? []]; event.target.value = ''; void upload(files, (path) => photos((now) => now.map((one) => one === image ? path : one))); }}/></label>
            {index > 0 && <button type="button" aria-label={`Make photo ${index + 1} the main photo`} onClick={() => photos((now) => [image, ...now.filter((one) => one !== image)])}>Make main</button>}
            {images.length > 1 && <button type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => photos((now) => now.filter((one) => one !== image))}>Remove</button>}</span>
        </li>)}</ul>
        {images.length < MAX_PHOTOS && <label className={`${styles.file} ${styles.add}`}>{adding ? 'Adding…' : 'Add photos'}<input type="file" accept="image/*" multiple disabled={adding} onChange={(event) => { const files = [...event.target.files ?? []].slice(0, MAX_PHOTOS - images.length); event.target.value = ''; void upload(files, (path) => photos((now) => [...now, path])); }}/></label>}
        {photoProblem && <p role="alert" className={styles.error}>{photoProblem}</p>}
      </fieldset>
      <label>Name<input required minLength={2} maxLength={120} value={text.name} onChange={(event) => edit({ name: event.target.value })}/></label>
      {!several ? <fieldset><legend>Price and stock</legend>
        <PriceAndStock row={lines[0].row} name={product.name} change={(update) => change([lines[0].key], update)}/>
        <details><summary>Measurements in inches</summary><Measurements row={lines[0].row} name={product.name} change={(update) => change([lines[0].key], update)}/></details>
        <button type="button" className={styles.link} onClick={addSize}>Sell it in several sizes</button>
      </fieldset> : <fieldset><legend>Sizes, prices and stock ({lines.length})</legend>
        {(lines.length > 5 || find) && <div className={styles.find}><label>Find a size<input type="search" value={find} placeholder="Such as wall or 36" onChange={(event) => setFind(event.target.value)}/></label>{find && <button type="button" className={styles.link} onClick={() => setFind('')}>Show all {lines.length} sizes</button>}</div>}
        {shown.length > 1 && <label>Set the stock of {shown.length === lines.length ? 'every size' : `these ${shown.length} sizes`}<select value="" onChange={(event) => { const stock = event.target.value; change(shown.map(({ key }) => key), { stock: stock === 'none' ? '' : stock, sample: '', ...(stock === 'order only' ? {} : { wait: '' }) }); }}><option value="" disabled>Choose</option><option value="in stock">In stock</option><option value="order only">Order only</option><option value="out of stock">Out of stock</option><option value="none">Not sure</option></select></label>}
        <ul className={styles.sizes}>{shown.map(({ key, row }) => { const name = row.option || row.code || 'the new size'; return <li key={key}>
          <div className={styles.sizeTop}><strong>{row.option || 'New size'}</strong><label className={styles.check}><input type="checkbox" checked={lower(row.show) !== 'no'} aria-label={`Sell ${name}`} onChange={(event) => change([key], { show: event.target.checked ? '' : 'no' })}/>Sold</label></div>
          <PriceAndStock row={row} name={name} change={(update) => change([key], update)}/>
          <details open={key >= product.rows.length || undefined}><summary>Name, code and measurements</summary>
            <div className={styles.pair}><label>Size name<input id={`size-name-${key}`} value={row.option} maxLength={200} placeholder="36 x 80" onChange={(event) => change([key], { option: event.target.value })}/></label>
            <label>Code<input value={row.code} maxLength={80} placeholder="B36" onChange={(event) => change([key], { code: event.target.value })}/></label></div>
            <Measurements row={row} name={name} change={(update) => change([key], update)}/>
            {lines.length > 1 && <button type="button" className={styles.link} aria-label={`Remove ${name}`} onClick={() => { changed(true); setLines(lines.filter((line) => line.key !== key)); }}>Remove this size</button>}
          </details>
        </li>; })}</ul>
        {!shown.length && <p>No sizes match.</p>}
        <button type="button" className={styles.link} onClick={addSize}>Add a size</button>
      </fieldset>}
      <details className={styles.section}><summary>Colors{text.colors.length > 0 && `: ${text.colors.join(', ')}`}</summary><ColorChoices value={text.colors} onChange={(colors) => edit({ colors })}/></details>
      <label>Description<textarea rows={4} maxLength={2000} value={text.description} onChange={(event) => edit({ description: event.target.value })}/></label>
      <label className={styles.check}><input type="checkbox" checked={text.published} onChange={(event) => edit({ published: event.target.checked })}/>Show this product to customers</label>
    </div>
    <div className={styles.foot}>{problem && <p role="alert" className={styles.error}>{problem}</p>}<button className="button button-primary" disabled={busy || adding}>{busy ? 'Saving…' : 'Save'}</button></div>
  </form>;
}

function NewForm({ data, category, call, saved, open, changed }: { data: OwnerViewData; category?: string; call: Call; saved: Saved; open: (target: Target) => void; changed: (yes: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  return <form className={styles.form} aria-label="Add a product" onSubmit={async (event) => {
    event.preventDefault();
    const typed = new FormData(event.currentTarget), name = String(typed.get('name'));
    setBusy(true); setProblem('');
    try {
      const { id } = await call('/api/admin/products', 'POST', { name, category: typed.get('category') }) as { id: string };
      saved(`${name} is added.`);
      changed(false);
      open({ id, name });
    } catch (error) { setProblem(messageOf(error)); setBusy(false); }
  }}>
    <div className={styles.body}>
      <label>Name<input name="name" required minLength={2} maxLength={120} placeholder="Such as Navy Shaker" onChange={() => changed(true)}/></label>
      <label>Category<select name="category" required defaultValue={data.collections.some(({ slug }) => slug === category) ? category : ''}><option value="" disabled>Choose one</option>{data.collections.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}</select></label>
      <p>That is all it needs. Next you can add photos, a price and more, now or later. Customers see it as soon as you add it.</p>
    </div>
    <div className={styles.foot}>{problem && <p role="alert" className={styles.error}>{problem}</p>}<button className="button button-primary" disabled={busy}>{busy ? 'Adding…' : 'Add and continue'}</button></div>
  </form>;
}

/** A file picker that is closed also sends a cancel event, so only the dialog's own one counts.
 * The browser's own dialog keeps the keyboard inside it and returns to the button that opened it. */
export default function OwnerPanel({ target, data, category, call, open, close, saved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [product, setProduct] = useState<EditableProduct | null>(null);
  const [error, setError] = useState('');
  const [unsaved, setUnsaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const id = typeof target === 'string' ? null : target.id;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    document.documentElement.classList.add('cart-open');
    return () => document.documentElement.classList.remove('cart-open');
  }, []);
  useEffect(() => {
    if (!id) return;
    let current = true;
    call(`/api/admin/products/${encodeURIComponent(id)}`).then((result) => { if (current) setProduct((result as { product: EditableProduct }).product); }, (problem) => { if (current) setError(messageOf(problem)); });
    return () => { current = false; };
  }, [id, call]);
  const finish = () => dialog.current?.close();
  const leave = () => { if (unsaved) setAsking(true); else finish(); };
  return <dialog ref={dialog} className={styles.panel} aria-labelledby="owner-panel-title" onClose={close} onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); leave(); }} onClick={(event) => { if (event.target === event.currentTarget) leave(); }}>
    <div className={styles.inside}>
      <div className={styles.head}><h2 id="owner-panel-title">{target === 'new' ? 'Add a product' : target === 'hidden' ? 'Hidden products' : `Edit ${target.name}`}</h2><button type="button" className="icon-button" aria-label="Close" onClick={leave}><CloseIcon/></button></div>
      {asking && <div className={styles.asking} role="alert"><p>Close without saving your changes?</p><button type="button" onClick={finish}>Close without saving</button><button type="button" onClick={() => setAsking(false)}>Keep editing</button></div>}
      {target === 'new' ? <NewForm data={data} category={category} call={call} saved={saved} open={open} changed={setUnsaved}/>
        : target === 'hidden' ? <div className={styles.body}><p>Customers cannot see these. Open one and tick &quot;Show this product to customers&quot; to bring it back.</p><ul className={styles.hidden}>{data.hidden.map((item) => <li key={item.id}><span>{item.name}</span><button type="button" className={styles.edit} aria-label={`Edit ${item.name}`} onClick={() => open(item)}>Edit</button></li>)}</ul></div>
        : error ? <div className={styles.body}><p role="alert" className={styles.error}>{error}</p><a href="/admin">Open the dashboard</a></div>
        : product ? <EditForm product={product} size={target.size} call={call} saved={saved} close={finish} changed={setUnsaved}/>
        : <p className={styles.body} role="status">Opening…</p>}
    </div>
  </dialog>;
}
