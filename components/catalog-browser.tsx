'use client';
import { useT } from '@/components/language';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { ProductSummary } from '@/lib/types';
import { facetLabel, findRows, PAGE_SIZE, readBrowseState, readFacets, SORTS, sortRows, toggleFilter, VIEWS, writeBrowseState } from '@/lib/browse';
import type { BrowseState, Facet, FacetName, Filters, Sort } from '@/lib/browse';
import { CatalogItem } from './catalog-item';
import styles from './catalog.module.css';
import { OTHER_COLOR, SWATCHES } from './swatches';
import { ArrowIcon, ChevronIcon, CloseIcon } from './icons';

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
  return <details open={startOpen} className={styles.facet}><summary>{facet.title}<ChevronIcon/></summary>
    <div role="group" aria-label={t(facet.title)} className={facet.bySize ? styles.sizes : `${styles.options} ${facet.name === 'color' ? styles.colors : ''}`}>{options.map(({ value, label, count, checked }) => <label key={value} data-empty={count === 0 && !checked} data-long={label.length > 11}>
      <input type="checkbox" checked={checked} onChange={() => onToggle(facet.name, value)}/>
      {facet.name === 'color' && <span className={styles.swatch} style={{ background: SWATCHES[value] ?? OTHER_COLOR }}/>}
      <span>{facet.bySize ? label : t(label)}</span>{!facet.bySize && facet.name !== 'color' && <span className={styles.number}><span className="sr-only">, </span>{count}</span>}
    </label>)}</div>
    {long && <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {count}', { count: facet.options.length })}<span className="sr-only"> ({t(facet.title)})</span></button>}
  </details>;
}

export function CatalogBrowser({ products }: { products: ProductSummary[] }) {
  const t = useT();
  const shop = products.some((product) => product.offer);
  const defaultView = shop ? 'list' : 'grid';
  const searchParams = useSearchParams();
  const address = searchParams.toString();
  const [state, setState] = useState<BrowseState>(() => readBrowseState(searchParams, defaultView));
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const known = useRef(address);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Back and Forward can deliver the address just after this list appears, so follow changes made elsewhere.
  useEffect(() => {
    if (address === known.current) return;
    known.current = address;
    clearTimeout(timer.current);
    setState(readBrowseState(new URLSearchParams(address), defaultView));
  }, [address, defaultView]);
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
  const { q, filters, sort } = state;
  const facets = useMemo(() => readFacets(products, { q, filters }), [products, q, filters]);
  // Worked out before any filter, so the choices shown do not move while someone filters.
  const common = useMemo(() => Object.fromEntries(readFacets(products, { q: '', filters: {} }).map(({ name, options }) => [name, options.toSorted((left, right) => right.count - left.count).slice(0, FIRST).map(({ value }) => value)])), [products]);
  const rows = useMemo(() => sortRows(findRows(products, { q, filters }), sort), [products, q, filters, sort]);
  const visible = rows.slice(0, state.pages * PAGE_SIZE);
  const chosen = (Object.entries(filters) as [FacetName, string[]][]).flatMap(([name, values]) => values.map((value) => ({ name, value })));
  // A size keeps its numbers; a color or style is put in the visitor's language.
  const shownFilter = (name: FacetName, value: string) => /\d/.test(value) ? facetLabel(name, value).replace(/^[A-Za-z]+/, (title) => t(title)) : t(facetLabel(name, value));
  const toggle = (name: FacetName, value: string, from: Filters = filters) => change({ filters: toggleFilter(from, name, value) });
  const reset = () => change({ q: '', filters: {}, sort: 'featured' });
  return <div className={styles.browser}>
    <aside className={styles.side} aria-label={t('Filters')} data-open={open}>
      {facets.map((facet) => <FacetGroup key={facet.name} facet={facet} common={common[facet.name] ?? []} onToggle={toggle}/>)}
      <button type="button" className={`button button-primary ${styles.showResults}`} onClick={() => { setOpen(false); setTimeout(() => bar.current?.scrollIntoView({ block: 'start' }), 50); }}>{rows.length === 1 ? t('Show 1 product') : t('Show {count} products', { count: rows.length })}</button>
    </aside>
    <div className={styles.main}>
      <div className={styles.bar} ref={bar}>
        <p role="status"><strong>{rows.length}</strong> {rows.length === 1 ? t('product found') : t('products found')}</p>
        <button type="button" className={styles.filterButton} aria-expanded={open} onClick={() => setOpen(!open)}>{t('Filters')}{chosen.length > 0 && ` (${chosen.length})`}</button>
        <label className={styles.sort}><span className="sr-only">{t('Sort products')}</span><select value={sort} onChange={(event) => change({ sort: event.target.value as Sort })}>{Object.entries(SORTS).filter(([value]) => shop || !value.startsWith('price')).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <div className={styles.views} role="group" aria-label={t('View')}>{VIEWS.map((view) => <button key={view} type="button" aria-pressed={state.view === view} onClick={() => change({ view, pages: state.pages })}>{view === 'list' ? t('List') : t('Grid')}</button>)}</div>
      </div>
      {chosen.length > 0 && <div className={styles.chosen}>{chosen.map(({ name, value }) => <button key={`${name}-${value}`} type="button" aria-label={t('Remove filter {name}', { name: shownFilter(name, value) })} onClick={() => toggle(name, value)}>{shownFilter(name, value)}<CloseIcon/></button>)}<button type="button" className={styles.clear} onClick={reset}>{t('Clear all')}</button></div>}
      {rows.length ? <ul className={state.view === 'list' ? styles.list : styles.grid}>{visible.map((row, index) => <li key={row.key}><CatalogItem row={row} view={state.view} priority={index < 3}/></li>)}</ul> : <div className="empty-state"><h2>{t('Nothing matches yet.')}</h2><p>{t('Try fewer filters or another word.')}</p><button type="button" className="button button-primary" onClick={reset}>{t('Show all products')}</button></div>}
      {visible.length < rows.length && <div className="catalog-more"><p>{t('Showing {shown} of {total}', { shown: visible.length, total: rows.length })}</p><button type="button" className="button button-primary" onClick={() => change({ pages: state.pages + 1 })}>{t('Show more')} <ArrowIcon/></button></div>}
    </div>
  </div>;
}
