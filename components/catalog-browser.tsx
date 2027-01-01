'use client';
import { useT } from '@/components/language';
import { addTransitionType, startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ProductSummary } from '@/lib/types';
import { countRows, facetLabel, findRows, PAGE_SIZE, readBrowseState, readFacets, SORTS, sortRows, sortsFor, toggleFilter, VIEW_COOKIE, VIEWS, writeBrowseState } from '@/lib/browse';
import type { BrowseState, Facet, FacetName, Filters, Sort, View } from '@/lib/browse';
import { CatalogItem } from './catalog-item';
import styles from './catalog.module.css';
import { OTHER_COLOR, SWATCHES } from './swatches';
import { ArrowIcon, ChevronIcon, CloseIcon, GridIcon, ListIcon } from './icons';
import { letGo, pullable, slideAway, slideIn } from './panels';

/** Long lists start with the choices most products come in. The rest are one press away. */
const FIRST = 8, LONG = 10;
/** Asked for least, so they start closed unless one is in use. */
const CLOSED: FacetName[] = ['length', 'height', 'depth'];

function FacetGroup({ facet, common, onToggle }: { facet: Facet; common: string[]; onToggle: (name: FacetName, value: string) => void }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const [startOpen] = useState(!CLOSED.includes(facet.name) || facet.options.some(({ checked }) => checked));
  const long = facet.options.length > LONG;
  const options = long && !all ? facet.options.filter(({ value, checked }) => checked || common.includes(value)) : facet.options;
  return <details open={startOpen} className={styles.facet}><summary>{t(facet.title)}<ChevronIcon/></summary>
    <div role="group" aria-label={t(facet.title)} className={facet.bySize ? styles.sizes : `${styles.options} ${facet.name === 'color' ? styles.colors : ''}`}>{options.map(({ value, label, count, checked }) => <label key={value} data-empty={count === 0 && !checked} data-long={(facet.bySize ? label : t(label)).length > 11}>
      <input type="checkbox" checked={checked} onChange={() => onToggle(facet.name, value)}/>
      {facet.name === 'color' && <span className={styles.swatch} style={{ background: SWATCHES[value] ?? OTHER_COLOR }}/>}
      <span>{facet.bySize ? label : t(label)}</span>{!facet.bySize && facet.name !== 'color' && <span className={styles.number}><span className="sr-only">, </span>{count}</span>}
    </label>)}</div>
    {long && <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {count}', { count: facet.options.length })}<span className="sr-only"> ({t(facet.title)})</span></button>}
  </details>;
}

/** On a phone the filters come up over the products. A finger can pull them down again by the top edge. */
function FilterSheet({ children, clear, done, onDone, onClose }: { children: ReactNode; clear?: () => void; done: string; onDone: () => void; onClose: () => void }) {
  const t = useT();
  const sheet = useRef<HTMLDialogElement>(null), grip = useRef<HTMLDivElement>(null);
  const leave = () => slideAway(sheet.current);
  useEffect(() => {
    const dialog = sheet.current!;
    slideIn(dialog);
    const release = pullable(dialog, grip.current!, () => slideAway(dialog));
    return () => { release(); letGo(); };
  }, []);
  return <dialog ref={sheet} tabIndex={-1} className={styles.sheet} aria-labelledby="filters-title" onCancel={(event) => { event.preventDefault(); leave(); }} onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) leave(); }}>
    <div className={styles.sheetBody}>
      <div ref={grip} className={styles.sheetHead}><h2 id="filters-title">{t('Filters')}</h2>{clear && <button type="button" className={styles.clear} onClick={clear}>{t('Clear all')}</button>}<button type="button" className="icon-button" aria-label={t('Close filters')} onClick={leave}><CloseIcon/></button></div>
      <div className={styles.sheetList}>{children}</div>
      <div className={styles.sheetFoot}><button type="button" className="button button-primary" onClick={() => { onDone(); leave(); }}>{done}</button></div>
    </div>
  </dialog>;
}

function remember(view: View) { document.cookie = `${VIEW_COOKIE}=${view}; path=/; max-age=31536000; samesite=lax`; }

/** `liked` is the view this visitor chose before, on this collection or another. */
export function CatalogBrowser({ products, liked }: { products: ProductSummary[]; liked?: View }) {
  const t = useT();
  const shop = products.some((product) => product.offer);
  const defaultView = shop ? 'list' : 'grid';
  const searchParams = useSearchParams();
  const address = searchParams.toString();
  const [state, setState] = useState<BrowseState>(() => readBrowseState(searchParams, liked ?? defaultView));
  const [open, setOpen] = useState(false);
  const results = useRef<HTMLDivElement>(null);
  const known = useRef(address);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Back and Forward can deliver the address just after this list appears, so follow changes made elsewhere.
  useEffect(() => {
    if (address === known.current) return;
    known.current = address;
    clearTimeout(timer.current);
    setState((old) => readBrowseState(new URLSearchParams(address), old.view));
  }, [address]);
  const change = (update: Partial<BrowseState>) => {
    const next = { ...state, pages: 1, ...update };
    setState(next);
    // Keep the address shareable. Browsers limit how often it may change, so wait for a pause in typing.
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      known.current = writeBrowseState(next, defaultView);
      window.history.replaceState(null, '', `${window.location.pathname}${known.current ? `?${known.current}` : ''}`);
    }, 250);
  };
  // Someone far down the list sees the first products that match, not whatever is left at that height.
  const toTop = () => {
    const top = results.current?.getBoundingClientRect().top ?? 0;
    if (top < parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)) results.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  // The same photos move to their new places, so nobody has to find theirs again.
  const look = (view: View) => {
    remember(view);
    startTransition(() => { addTransitionType('layout'); change({ view, pages: state.pages }); });
  };
  const { q, filters, sort } = state;
  const facets = useMemo(() => readFacets(products, { q, filters }, t), [products, q, filters, t]);
  // Worked out before any filter, so the choices shown do not move while someone filters.
  const common = useMemo(() => Object.fromEntries(readFacets(products, { q: '', filters: {} }).map(({ name, options }) => [name, options.toSorted((left, right) => right.count - left.count).slice(0, FIRST).map(({ value }) => value)])), [products]);
  const rows = useMemo(() => sortRows(findRows(products, { q, filters }), sort, t), [products, q, filters, sort, t]);
  const count = countRows(rows);
  const visible = rows.slice(0, state.pages * PAGE_SIZE);
  const chosen = (Object.entries(filters) as [FacetName, string[]][]).flatMap(([name, values]) => values.map((value) => ({ name, value })));
  // A size keeps its numbers; a color or style is put in the visitor's language.
  const shownFilter = (name: FacetName, value: string) => /\d/.test(value) ? facetLabel(name, value).replace(/^[A-Za-z]+/, (title) => t(title)) : t(facetLabel(name, value));
  const toggle = (name: FacetName, value: string, from: Filters = filters) => { toTop(); change({ filters: toggleFilter(from, name, value) }); };
  const reset = () => { toTop(); change({ q: '', filters: {}, sort: 'featured' }); };
  const groups = facets.map((facet) => <FacetGroup key={facet.name} facet={facet} common={common[facet.name] ?? []} onToggle={toggle}/>);
  return <div className={styles.browser}>
    {open ? <FilterSheet clear={chosen.length ? reset : undefined} done={count.sizes ? t('Show {count} sizes', { count: count.sizes }) : count.products === 1 ? t('Show 1 product') : t('Show {count} products', { count: count.products })} onDone={toTop} onClose={() => setOpen(false)}>{groups}</FilterSheet> : <aside className={styles.side} aria-label={t('Filters')}>{groups}</aside>}
    <div className={styles.main} ref={results}>
      <div className={styles.bar}>
        <p role="status"><strong>{rows.length}</strong> {count.sizes ? count.products === 1 ? t('sizes in 1 product') : t('sizes in {count} products', { count: count.products }) : count.products === 1 ? t('product found') : t('products found')}</p>
        <button type="button" className={styles.filterButton} aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('Filters')}{chosen.length > 0 && ` (${chosen.length})`}</button>
        <label className={styles.sort}><span className="sr-only">{t('Sort products')}</span><select value={sort} onChange={(event) => { toTop(); change({ sort: event.target.value as Sort }); }}>{sortsFor(products).map((value) => <option key={value} value={value}>{t(SORTS[value])}</option>)}</select></label>
        <div className={styles.views} role="group" aria-label={t('View')}>{VIEWS.map((view) => <button key={view} type="button" aria-pressed={state.view === view} onClick={() => look(view)}>{view === 'list' ? <><ListIcon/><span>{t('List')}</span></> : <><GridIcon/><span>{t('Grid')}</span></>}</button>)}</div>
      </div>
      {chosen.length > 0 && <div className={styles.chosen}>{chosen.map(({ name, value }) => <button key={`${name}-${value}`} type="button" aria-label={t('Remove filter {name}', { name: shownFilter(name, value) })} onClick={() => toggle(name, value)}>{shownFilter(name, value)}<CloseIcon/></button>)}<button type="button" className={styles.clear} onClick={reset}>{t('Clear all')}</button></div>}
      {rows.length ? <ul className={state.view === 'list' ? styles.list : styles.grid}>{visible.map((row, index) => <li key={row.key}><CatalogItem row={row} view={state.view} priority={index < 3}/></li>)}</ul> : <div className="empty-state"><h2>{t('Nothing matches yet.')}</h2><p>{t('Try fewer filters or another word.')}</p><button type="button" className="button button-primary" onClick={reset}>{t('Show all products')}</button></div>}
      {visible.length < rows.length && <div className="catalog-more"><p>{t('Showing {shown} of {total}', { shown: visible.length, total: rows.length })}</p><button type="button" className="button button-primary" onClick={() => change({ pages: state.pages + 1 })}>{t('Show more')} <ArrowIcon/></button></div>}
    </div>
  </div>;
}
