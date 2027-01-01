import { english } from './i18n';
import type { Translate } from './i18n';
import { itemName } from './names';
import { searchText, searchWords } from './search';
import { inches, offerOf, sizeOf } from './shop';
import type { ItemSize, ShopItem, SizeChoice } from './shop';
import type { Product, ProductSummary } from './types';

export const PAGE_SIZE = 24;
export const SORTS = { featured: 'Featured', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low', 'name-asc': 'Name: A to Z', 'name-desc': 'Name: Z to A' } as const;
export type Sort = keyof typeof SORTS;
export const VIEWS = ['list', 'grid'] as const;
export type View = (typeof VIEWS)[number];
/** Remembers whether a visitor likes the list or the grid. */
export const VIEW_COOKIE = 'hid_view';

/** One line in the list: a whole product, or one of its sizes once the customer filters or searches by size. */
export interface CatalogRow { key: string; product: ProductSummary; choice?: SizeChoice }

const inch = (value: string) => inches(Number(value));
/** One-size products such as sinks are sold by the whole inch, so a 32-7/8" sink is found under 33". */
const measure = (name: 'width' | 'length' | 'height' | 'depth') => ({ choice }: CatalogRow): string[] => {
  const value = choice?.size?.[name];
  return value ? [String(choice.option ? value : Math.round(value))] : [];
};
const FACETS = {
  color: { title: 'Color', bySize: false, /* White with gold veins is found under white too. */ read: ({ product }: CatalogRow) => product.colors?.flatMap((color) => color.includes(' and ') ? [color, color.split(' and ')[0]] : [color]) ?? [], show: (value: string) => value },
  style: { title: 'Style', bySize: false, read: ({ product }: CatalogRow) => product.style ? [product.style] : [], show: (value: string) => value },
  width: { title: 'Width', bySize: true, read: measure('width'), show: inch },
  length: { title: 'Length', bySize: true, read: measure('length'), show: inch },
  height: { title: 'Height', bySize: true, read: measure('height'), show: inch },
  depth: { title: 'Depth', bySize: true, read: measure('depth'), show: inch },
} as const;
export type FacetName = keyof typeof FACETS;
export const FACET_NAMES = Object.keys(FACETS) as FacetName[];
export type Filters = Partial<Record<FacetName, string[]>>;
export interface BrowseState { q: string; filters: Filters; sort: Sort; view: View; pages: number }
export interface Facet { name: FacetName; title: string; bySize: boolean; options: { value: string; label: string; count: number; checked: boolean }[] }

/** Facts worth showing in a list. The importer's own notes are left out, and so are dimensions already shown as a size. */
export function factsOf(product: Pick<Product, 'specifications'>, size?: ItemSize | null) {
  return product.specifications.filter((fact) => !(size && / dimensions$/.test(fact.label)) && fact.label !== 'Source listing' && fact.value !== 'Confirm with showroom');
}

export function summarize(products: Product[], items?: Map<string, ShopItem[]>, fills?: (category: string, image: string) => boolean): ProductSummary[] {
  return products.map((product) => {
    const choices = items?.get(product.id);
    const only = choices?.length === 1 ? choices[0].size : null;
    return {
      id: product.id, slug: product.slug, name: product.name, category: product.category, categoryName: product.categoryName, style: product.style, images: product.images.slice(0, 2),
      colors: product.colors, facts: [...(only ? [sizeOf(only)] : []), ...factsOf(product, only).map((fact) => `${fact.label}: ${fact.value}`)].slice(0, 4),
      offer: choices && offerOf(choices), fills: fills?.(product.category, product.images[0]) || undefined,
      sizes: choices && (choices.length > 1 || only) ? choices.map(({ id, code, option, size, details, stock, wait, sample, price }) => ({ id, code, option, size, details, stock, wait, sample, price })) : undefined,
    };
  });
}

export function readBrowseState(params: { get(name: string): string | null; getAll(name: string): string[] }, defaultView: View): BrowseState {
  const sort = params.get('sort'), view = params.get('view');
  const pages = Number(params.get('pages'));
  const filters: Filters = {};
  // A size is a number of inches. Anything else in an address is left out.
  for (const name of FACET_NAMES) { const values = [...new Set(params.getAll(name))].filter((value) => !FACETS[name].bySize || /^\d{1,3}(\.\d{1,4})?$/.test(value)).slice(0, 30); if (values.length) filters[name] = values; }
  return {
    q: (params.get('q') || '').slice(0, 200), filters,
    sort: sort && Object.hasOwn(SORTS, sort) ? sort as Sort : 'featured',
    view: VIEWS.find((name) => name === view) ?? defaultView,
    pages: Number.isInteger(pages) && pages > 0 ? Math.min(pages, 100) : 1,
  };
}

export function writeBrowseState(state: BrowseState, defaultView: View): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q.trim());
  for (const name of FACET_NAMES) for (const value of state.filters[name] ?? []) params.append(name, value);
  if (state.sort !== 'featured') params.set('sort', state.sort);
  if (state.view !== defaultView) params.set('view', state.view);
  if (state.pages > 1) params.set('pages', String(state.pages));
  return params.toString();
}

export function toggleFilter(filters: Filters, name: FacetName, value: string): Filters {
  const values = filters[name] ?? [];
  const next = values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
  return Object.fromEntries(Object.entries({ ...filters, [name]: next }).filter(([, chosen]) => chosen.length));
}

const textOf = ({ product, choice }: CatalogRow) => `${searchText(product)} ${choice ? `${choice.option} ${choice.code} ${choice.details.join(' ')}`.toLowerCase() : ''}`;

/** Every word must appear, in any order, so "shaker white" finds "White Shaker". */
export function findRows(products: ProductSummary[], { q, filters }: Pick<BrowseState, 'q' | 'filters'>): CatalogRow[] {
  const words = searchWords(q);
  const chosen = FACET_NAMES.filter((name) => filters[name]?.length);
  const bySize = chosen.some((name) => FACETS[name].bySize);
  return products.flatMap((product) => {
    const whole: CatalogRow = { key: product.id, product };
    const rows = (product.sizes?.map((choice): CatalogRow => ({ key: choice.id, product, choice })) ?? [whole])
      .filter((row) => chosen.every((name) => FACETS[name].read(row).some((value) => filters[name]!.includes(value))));
    if (!rows.length) return [];
    const text = textOf(whole);
    if (!product.sizes || (!bySize && words.every((word) => text.includes(word)))) return words.every((word) => text.includes(word)) ? [whole] : [];
    return rows.filter((row) => { const own = textOf(row); return words.every((word) => own.includes(word)); });
  });
}

/** Once someone filters by size, each line is one size of a product, so a count of products would be wrong. */
export function countRows(rows: CatalogRow[]): { products: number; sizes: number } {
  const products = new Set(rows.map(({ product }) => product.id)).size;
  return { products, sizes: rows.length > products ? rows.length : 0 };
}

/** Sorting by price does nothing until something here has a price. */
export const sortsFor = (products: ProductSummary[]): Sort[] => (Object.keys(SORTS) as Sort[]).filter((sort) => !sort.startsWith('price') || products.some(({ offer }) => offer?.price));
const priceOf = ({ product, choice }: CatalogRow) => (choice ? choice.price : product.offer?.price)?.priceCents;
/** `t` sorts the names as the visitor reads them. */
export function sortRows(rows: CatalogRow[], sort: Sort, t: Translate = english): CatalogRow[] {
  if (sort === 'featured') return rows;
  const direction = sort.endsWith('asc') ? 1 : -1;
  if (sort.startsWith('name')) return rows.map((row) => ({ row, name: itemName(t, { id: row.key, productName: row.product.name, option: row.choice?.option ?? '' }) })).sort((left, right) => direction * left.name.localeCompare(right.name, 'en-US', { numeric: true })).map(({ row }) => row);
  // Products without a price always come last.
  return rows.toSorted((left, right) => {
    const [first, second] = [priceOf(left), priceOf(right)];
    return first === undefined || second === undefined ? Number(first === undefined) - Number(second === undefined) : direction * (first - second);
  });
}

/** The colors, styles and sizes these products really come in, each with the number of results it would give. `t` sorts the names as the visitor reads them. */
export function readFacets(products: ProductSummary[], { q, filters }: Pick<BrowseState, 'q' | 'filters'>, t: Translate = english): Facet[] {
  const units = products.flatMap((product): CatalogRow[] => product.sizes?.map((choice) => ({ key: choice.id, product, choice })) ?? [{ key: product.id, product }]);
  return FACET_NAMES.map((name) => {
    const { title, bySize, read, show } = FACETS[name];
    const values = [...new Set(units.flatMap(read))];
    if (bySize) values.sort((left, right) => Number(left) - Number(right)); else values.sort((left, right) => t(left).localeCompare(t(right), 'en-US'));
    // Flooring is grouped by series, so its filter says so.
    const named = name === 'style' && values.length > 0 && values.every((value) => value.endsWith(' Series')) ? 'Series' : title;
    return { name, title: named, bySize, options: values.map((value) => ({ value, label: show(value), count: findRows(products, { q, filters: { ...filters, [name]: [value] } }).length, checked: Boolean(filters[name]?.includes(value)) })) };
  }).filter(({ options }) => options.length);
}
export function facetLabel(name: FacetName, value: string): string { return `${FACETS[name].bySize ? `${FACETS[name].title} ` : ''}${FACETS[name].show(value)}`; }
