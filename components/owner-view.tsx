'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, lazy, Suspense, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { EditableProduct } from '@/lib/server/products';
import { CUSTOMER_VIEW_COOKIE } from '@/lib/types';
import type { OwnerViewData } from '@/lib/types';
import styles from './owner-view.module.css';

// Loaded only when the owner opens it, so customers never download it.
const OwnerPanel = lazy(() => import('./owner-panel'));

export type Target = { id: string; name: string; size?: string };
type Opened = Target | 'new' | 'hidden' | null;
const EditContext = createContext<((target: Target) => void) | null>(null);

/** Nothing at all, unless the page came with the owner view and editing is on. */
export function EditButton({ id, name, size }: Target) {
  const edit = useContext(EditContext);
  return edit && <button type="button" className={styles.edit} aria-label={`Edit ${name}`} onClick={() => edit({ id, name, size })}>Edit</button>;
}

/** What a save sends. The same facts, sent again, put a product back. */
const factsOf = ({ name, description, images, published, colors, style, rows }: EditableProduct) => ({ name, description, images, published, colors, style, rows });
async function call(url: string, method = 'GET', body?: unknown) {
  const response = await fetch(url, { method, cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'That did not work. Please try again.');
  return result;
}

export function OwnerView({ data, children }: { data: OwnerViewData; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [editing, setEditing] = useState(!data.asCustomer);
  const [opened, setOpened] = useState<Opened>(null);
  const [notice, setNotice] = useState<{ text: string; before?: EditableProduct; after?: EditableProduct } | null>(null);
  const [busy, setBusy] = useState(false);
  const open = (target: Opened) => { setNotice(null); setOpened(target); };
  const edit = useMemo(() => editing ? (target: Target) => { setNotice(null); setOpened(target); } : null, [editing]);
  /** The server is told too, so everything on the page is what a customer gets. */
  function look(asCustomer: boolean) {
    document.cookie = `${CUSTOMER_VIEW_COOKIE}=yes; path=/; SameSite=Lax${asCustomer ? '' : '; max-age=0'}`;
    setNotice(null); setEditing(!asCustomer);
    router.refresh();
  }
  async function undo(before: EditableProduct, after: EditableProduct) {
    setBusy(true);
    try {
      const url = `/api/admin/products/${encodeURIComponent(after.id)}`;
      const { product } = await call(url) as { product: EditableProduct };
      if (JSON.stringify(factsOf(product)) !== JSON.stringify(factsOf(after))) throw new Error(`${product.name} was changed again since then, so nothing was undone. Open it to edit it.`);
      await call(url, 'PUT', { ...factsOf(before), listId: product.listId });
      setNotice({ text: `${before.name} is back as it was.` });
      router.refresh();
    } catch (error) { setNotice({ text: error instanceof Error ? error.message : 'That could not be undone.' }); }
    finally { setBusy(false); }
  }
  // The dashboard has its own controls.
  if (path.startsWith('/admin')) return children;
  const after = notice?.after;
  return <EditContext value={edit}>
    {children}
    <section className={styles.bar} aria-label="Owner view">
      <div role="status" className={styles.notice}>{notice && <><span>{notice.text}</span>
        {after?.published && path !== `/products/${after.slug}` && <Link href={`/products/${after.slug}`}>See it</Link>}
        {notice.before && after && <button type="button" disabled={busy} onClick={() => void undo(notice.before!, after)}>{busy ? 'Undoing…' : 'Undo'}</button>}
        <button type="button" onClick={() => setNotice(null)}>Dismiss</button></>}</div>
      <div className={styles.tools}>
        {editing ? <>
          <button type="button" className={styles.main} onClick={() => open('new')}>Add a product</button>
          {data.hidden.length > 0 && <button type="button" onClick={() => open('hidden')}>Hidden ({data.hidden.length})</button>}
          <button type="button" onClick={() => look(true)}>See as customer</button>
        </> : <button type="button" className={styles.main} onClick={() => look(false)}>Back to editing</button>}
        <a href="/admin">Dashboard</a>
      </div>
    </section>
    {opened && <Suspense fallback={null}><OwnerPanel key={typeof opened === 'string' ? opened : opened.id} target={opened} data={data} category={/^\/collections\/([^/]+)/.exec(path)?.[1]} call={call} open={setOpened} close={() => setOpened(null)} saved={(text, before, product) => { setNotice({ text, before, after: product }); router.refresh(); }}/></Suspense>}
  </EditContext>;
}
