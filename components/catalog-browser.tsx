'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { Category, ProductSummary } from '@/lib/types';
import { filterProducts, PAGE_SIZE, readBrowseState, SORTS, writeBrowseState } from '@/lib/browse';
import type { BrowseState, Sort } from '@/lib/browse';
import { STOCK_LABELS } from '@/lib/shop';
import type { Stock } from '@/lib/shop';
import { ArrowIcon, SearchIcon, CloseIcon } from './icons';
import { ProductCard } from './product-card';

function options(products: ProductSummary[], category: string, field: 'style' | 'color'): string[] {
  return [...new Set(products.filter((product) => !category || product.category === category).map((product) => product[field]).filter((value): value is string => Boolean(value)))].sort();
}

function FilterSelect({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return <label className="filter-select"><span className="sr-only">{label}</span><select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>{children}</select></label>;
}

export function CatalogBrowser({ products, categories, initialCategory = '' }: { products: ProductSummary[]; categories: Pick<Category, 'slug' | 'name'>[]; initialCategory?: string }) {
  const searchParams = useSearchParams();
  const address = searchParams.toString();
  const [state, setState] = useState<BrowseState>(() => readBrowseState(searchParams, initialCategory));
  const known = useRef(address);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Back and Forward can deliver the address just after this list appears, so follow changes made elsewhere.
  useEffect(() => {
    if (address === known.current) return;
    known.current = address;
    clearTimeout(timer.current);
    setState(readBrowseState(new URLSearchParams(address), initialCategory));
  }, [address, initialCategory]);
  const change = (update: Partial<BrowseState>) => {
    const next = { ...state, pages: 1, ...update };
    setState(next);
    // Keep the address shareable. Browsers limit how often it may change, so wait for a pause in typing.
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      known.current = writeBrowseState(next, initialCategory);
      window.history.replaceState(null, '', `${window.location.pathname}${known.current ? `?${known.current}` : ''}`);
    }, 250);
  };
  const styles = useMemo(() => options(products, state.category, 'style'), [products, state.category]);
  const colors = useMemo(() => options(products, state.category, 'color'), [products, state.category]);
  const shop = products.some((product) => product.offer);
  const filtered = useMemo(() => filterProducts(products, state), [products, state]);
  const visible = filtered.slice(0, state.pages * PAGE_SIZE);
  const reset = () => change({ q: '', category: '', style: '', color: '', stock: '', sort: 'featured' });
  const filtering = Boolean(state.q || state.category || state.style || state.color || state.stock);
  return <div className="catalog-browser">
    <div className="catalog-controls">
      <div className="search-field"><SearchIcon/><input type="search" aria-label="Search products" placeholder="Find a finish, style, or product…" maxLength={200} value={state.q} onChange={(event) => change({ q: event.target.value })}/>{state.q && <button className="icon-button" aria-label="Clear product search" onClick={() => change({ q: '' })}><CloseIcon/></button>}</div>
      <FilterSelect label="Filter by collection" value={state.category} onChange={(category) => change({ category, style: '', color: '' })}><option value="">All collections</option>{categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</FilterSelect>
      {styles.length > 0 && <FilterSelect label="Filter by style" value={state.style} onChange={(style) => change({ style })}><option value="">All styles</option>{styles.map((item) => <option key={item} value={item}>{item}</option>)}</FilterSelect>}
      {colors.length > 0 && <FilterSelect label="Filter by color" value={state.color} onChange={(color) => change({ color })}><option value="">All colors</option>{colors.map((item) => <option key={item} value={item}>{item}</option>)}</FilterSelect>}
      {shop && <FilterSelect label="Filter by availability" value={state.stock} onChange={(stock) => change({ stock: stock as Stock | '' })}><option value="">Any availability</option>{Object.entries(STOCK_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</FilterSelect>}
      <FilterSelect label="Sort products" value={state.sort} onChange={(sort) => change({ sort: sort as Sort })}>{Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</FilterSelect>
    </div>
    <div className="catalog-results-meta"><p aria-live="polite">{filtered.length} {filtered.length === 1 ? 'possibility' : 'possibilities'} for your space</p>{filtering && <button className="text-link" onClick={reset}>Clear filters <CloseIcon/></button>}{!shop && <Link href="/quote" className="catalog-quote-hint">Save your favorites to request a quote ↗</Link>}</div>
    {filtered.length ? <div className="product-grid">{visible.map((product, index) => <ProductCard key={product.id} product={product} priority={index < 3}/>)}</div> : <div className="empty-state"><p className="eyebrow">A FRESH START</p><h2>No matches this time.</h2><p>Try a different finish, product name, or collection.</p><button className="button button-primary" onClick={reset}>Explore all products</button></div>}
    {visible.length < filtered.length && <div className="catalog-more"><p>Showing {visible.length} of {filtered.length}</p><button className="button button-primary" onClick={() => change({ pages: state.pages + 1 })}>Show more <ArrowIcon/></button></div>}
  </div>;
}
