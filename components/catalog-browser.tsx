'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { Category, ProductSummary } from '@/lib/types';
import { facetLabel, findRows, PAGE_SIZE, readBrowseState, readFacets, SORTS, sortRows, toggleFilter, VIEWS, writeBrowseState } from '@/lib/browse';
import type { BrowseState, Facet, FacetName, Filters, Sort } from '@/lib/browse';
import { CatalogItem } from './catalog-item';
import styles from './catalog.module.css';
import { ArrowIcon, ChevronIcon, CloseIcon, SearchIcon } from './icons';

const SWATCHES: Record<string, string> = { Gray: '#8b8f91', White: '#fff', Black: '#222', Blue: '#1f3a5c', Green: '#5f6e4c', Brown: '#4a3027', 'Wood tones': '#b5834f' };

function FacetGroup({ facet, onToggle }: { facet: Facet; onToggle: (name: FacetName, value: string) => void }) {
  const measure = facet.bySize && facet.name !== 'type';
  return <details open className={styles.facet}><summary>{facet.title}<ChevronIcon/></summary>
    <div role="group" aria-label={facet.title} className={measure ? styles.sizes : `${styles.options} ${facet.name === 'color' ? styles.colors : ''}`}>{facet.options.map(({ value, label, count, checked }) => <label key={value} data-empty={count === 0 && !checked}>
      <input type="checkbox" checked={checked} onChange={() => onToggle(facet.name, value)}/>
      {facet.name === 'color' && <span className={styles.swatch} style={{ background: SWATCHES[value] }}/>}
      <span>{label}</span>{!measure && facet.name !== 'color' && <span className={styles.number}><span className="sr-only">, </span>{count}</span>}
    </label>)}</div>
  </details>;
}

export function CatalogBrowser({ products, categories, current = '' }: { products: ProductSummary[]; categories: (Pick<Category, 'slug' | 'name'> & { count: number })[]; current?: string }) {
  const shop = products.some((product) => product.offer);
  const defaultView = shop ? 'list' : 'grid';
  const searchParams = useSearchParams();
  const address = searchParams.toString();
  const [state, setState] = useState<BrowseState>(() => readBrowseState(searchParams, defaultView));
  const [open, setOpen] = useState(false);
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
  const rows = useMemo(() => sortRows(findRows(products, { q, filters }), sort), [products, q, filters, sort]);
  const visible = rows.slice(0, state.pages * PAGE_SIZE);
  const chosen = (Object.entries(filters) as [FacetName, string[]][]).flatMap(([name, values]) => values.map((value) => ({ name, value })));
  const toggle = (name: FacetName, value: string, from: Filters = filters) => change({ filters: toggleFilter(from, name, value) });
  const reset = () => change({ q: '', filters: {}, sort: 'featured' });
  const suffix = q.trim() ? `?${new URLSearchParams({ q: q.trim() })}` : '';
  return <div className={styles.browser}>
    <aside className={styles.side} aria-label="Filters" data-open={open}>
      <details open className={styles.facet}><summary>Category<ChevronIcon/></summary><nav aria-label="Categories" className={styles.categories}>{categories.map(({ slug, name, count }) => <Link key={slug} href={`${slug ? `/collections/${slug}` : '/products'}${suffix}`} aria-current={slug === current ? 'page' : undefined}>{name}<span className={styles.number}><span className="sr-only">, </span>{count}</span></Link>)}</nav></details>
      {facets.map((facet) => <FacetGroup key={facet.name} facet={facet} onToggle={toggle}/>)}
    </aside>
    <div className={styles.main}>
      <div className={styles.search}><SearchIcon/><input type="search" aria-label="Search products" placeholder="Search products" maxLength={200} value={q} onChange={(event) => change({ q: event.target.value })}/>{q && <button type="button" className="icon-button" aria-label="Clear product search" onClick={() => change({ q: '' })}><CloseIcon/></button>}</div>
      <div className={styles.bar}>
        <p role="status"><strong>{rows.length}</strong> {rows.length === 1 ? 'product' : 'products'} found</p>
        <button type="button" className={styles.filterButton} aria-expanded={open} onClick={() => setOpen(!open)}>Filters{chosen.length > 0 && ` (${chosen.length})`}</button>
        <label className={styles.sort}><span className="sr-only">Sort products</span><select value={sort} onChange={(event) => change({ sort: event.target.value as Sort })}>{Object.entries(SORTS).filter(([value]) => shop || !value.startsWith('price')).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className={styles.views} role="group" aria-label="View">{VIEWS.map((view) => <button key={view} type="button" aria-pressed={state.view === view} onClick={() => change({ view, pages: state.pages })}>{view === 'list' ? 'List' : 'Grid'}</button>)}</div>
      </div>
      {chosen.length > 0 && <div className={styles.chosen}>{chosen.map(({ name, value }) => <button key={`${name}-${value}`} type="button" aria-label={`Remove filter ${facetLabel(name, value)}`} onClick={() => toggle(name, value)}>{facetLabel(name, value)}<CloseIcon/></button>)}<button type="button" className={styles.clear} onClick={reset}>Clear all</button></div>}
      {rows.length ? <ul className={state.view === 'list' ? styles.list : styles.grid}>{visible.map((row, index) => <li key={row.key}><CatalogItem row={row} view={state.view} priority={index < 3}/></li>)}</ul> : <div className="empty-state"><h2>Nothing matches yet.</h2><p>Try fewer filters or another word.</p><button type="button" className="button button-primary" onClick={reset}>Show all products</button></div>}
      {visible.length < rows.length && <div className="catalog-more"><p>Showing {visible.length} of {rows.length}</p><button type="button" className="button button-primary" onClick={() => change({ pages: state.pages + 1 })}>Show more <ArrowIcon/></button></div>}
    </div>
  </div>;
}
