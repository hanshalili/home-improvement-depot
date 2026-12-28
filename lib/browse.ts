import { inches, offerOf, sizeOf, STOCK_LABELS } from './shop';
import type { ItemSize, ShopItem, SizeChoice } from './shop';
import type { Product, ProductSummary } from './types';

export const PAGE_SIZE = 24;
export const SORTS = { featured: 'Featured', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low', 'name-asc': 'Name: A to Z', 'name-desc': 'Name: Z to A' } as const;
export type Sort = keyof typeof SORTS;
export const VIEWS = ['list', 'grid'] as const;
export type View = (typeof VIEWS)[number];

/** One line in the list: a whole product, or one of its sizes once the customer filters or searches by size. */
export interface CatalogRow { key: string; product: ProductSummary; choice?: SizeChoice }

const label = (value: string) => value;
const inch = (value: string) => inches(Number(value));
const FACETS = {
  color: { title: 'Color', bySize: false, read: ({ product }: CatalogRow) => product.color, show: label },
  width: { title: 'Width', bySize: true, read: ({ choice }: CatalogRow) => choice?.size?.width?.toString(), show: inch },
  length: { title: 'Length', bySize: true, read: ({ choice }: CatalogRow) => choice?.size?.length?.toString(), show: inch },
  height: { title: 'Height', bySize: true, read: ({ choice }: CatalogRow) => choice?.size?.height?.toString(), show: inch },
  depth: { title: 'Depth', bySize: true, read: ({ choice }: CatalogRow) => choice?.size?.depth?.toString(), show: inch },
  type: { title: 'Cabinet type', bySize: true, read: ({ choice }: CatalogRow) => choice?.size?.cabinet?.group, show: label },
  stock: { title: 'Availability', bySize: false, read: ({ product, choice }: CatalogRow) => (choice ? choice.stock : product.offer?.stocks[0]) || undefined, show: (value: string) => STOCK_LABELS[value as keyof typeof STOCK_LABELS] },
  style: { title: 'Style', bySize: false, read: ({ product }: CatalogRow) => product.style, show: label },
} as const;
export type FacetName = keyof typeof FACETS;
export const FACET_NAMES = Object.keys(FACETS) as FacetName[];
export type Filters = Partial<Record<FacetName, string[]>>;
export interface BrowseState { q: string; filters: Filters; sort: Sort; view: View; pages: number }
export interface Facet { name: FacetName; title: string; bySize: boolean; narrows: boolean; options: { value: string; label: string; count: number; checked: boolean }[] }

// Only cabinet names state a colour. Other collections use model codes, so no colour is guessed for them.
const COLORS: [string, RegExp][] = [
  ['Gray', /gr[ae]y/i],
  ['White', /white/i],
  ['Black', /black/i],
  ['Blue', /blue/i],
  ['Green', /green/i],
  ['Brown', /espresso|mocha/i],
  ['Wood tones', /oak|walnut/i],
];
export function colorOf(product: Pick<Product, 'name' | 'category'>): string | undefined {
  return product.category === 'cabinets' ? COLORS.find(([, pattern]) => pattern.test(product.name))?.[0] : undefined;
}

/** Facts worth showing in a list. The importer's own notes are left out, and so are dimensions already shown as a size. */
export function factsOf(product: Pick<Product, 'specifications'>, size?: ItemSize | null) {
  return product.specifications.filter((fact) => !(size && / dimensions$/.test(fact.label)) && fact.label !== 'Source listing' && fact.value !== 'Confirm with showroom');
}

export function summarize(products: Product[], items?: Map<string, ShopItem[]>): ProductSummary[] {
  return products.map((product) => {
    const choices = items?.get(product.id);
    const only = choices?.length === 1 ? choices[0].size : null;
    return {
      id: product.id, slug: product.slug, name: product.name, category: product.category, categoryName: product.categoryName, style: product.style, images: product.images.slice(0, 1),
      color: colorOf(product), facts: [...(only ? [sizeOf(only)] : []), ...factsOf(product, only).map((fact) => `${fact.label}: ${fact.value}`)].slice(0, 4),
      offer: choices && offerOf(choices),
      sizes: choices && (choices.length > 1 || only) ? choices.map(({ id, code, option, size, details, stock, wait, sample, price }) => ({ id, code, option, size, details, stock, wait, sample, price })) : undefined,
    };
  });
}

export function readBrowseState(params: { get(name: string): string | null; getAll(name: string): string[] }, defaultView: View): BrowseState {
  const sort = params.get('sort'), view = params.get('view');
  const pages = Number(params.get('pages'));
  const filters: Filters = {};
  for (const name of FACET_NAMES) { const values = [...new Set(params.getAll(name))].slice(0, 30); if (values.length) filters[name] = values; }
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

const textOf = ({ product, choice }: CatalogRow) => `${product.name} ${product.categoryName} ${product.style || ''} ${product.color || ''} ${choice ? `${choice.option} ${choice.code} ${choice.details.join(' ')}` : ''}`.toLowerCase();

/** Every word must appear, in any order, so "shaker white" finds "White Shaker". */
export function findRows(products: ProductSummary[], { q, filters }: Pick<BrowseState, 'q' | 'filters'>): CatalogRow[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const chosen = FACET_NAMES.filter((name) => filters[name]?.length);
  const bySize = chosen.some((name) => FACETS[name].bySize);
  return products.flatMap((product) => {
    const whole: CatalogRow = { key: product.id, product };
    const rows = (product.sizes?.map((choice): CatalogRow => ({ key: choice.id, product, choice })) ?? [whole])
      .filter((row) => chosen.every((name) => { const value = FACETS[name].read(row); return value !== undefined && filters[name]!.includes(value); }));
    if (!rows.length) return [];
    const text = textOf(whole);
    if (!product.sizes || (!bySize && words.every((word) => text.includes(word)))) return words.every((word) => text.includes(word)) ? [whole] : [];
    return rows.filter((row) => { const own = textOf(row); return words.every((word) => own.includes(word)); });
  });
}

const priceOf = ({ product, choice }: CatalogRow) => (choice ? choice.price : product.offer?.price)?.priceCents;
export function sortRows(rows: CatalogRow[], sort: Sort): CatalogRow[] {
  if (sort === 'featured') return rows;
  const direction = sort.endsWith('asc') ? 1 : -1;
  if (sort.startsWith('name')) return rows.toSorted((left, right) => direction * `${left.product.name} ${left.choice?.option ?? ''}`.localeCompare(`${right.product.name} ${right.choice?.option ?? ''}`, 'en-US', { numeric: true }));
  // Products without a price always come last.
  return rows.toSorted((left, right) => {
    const [first, second] = [priceOf(left), priceOf(right)];
    return first === undefined || second === undefined ? Number(first === undefined) - Number(second === undefined) : direction * (first - second);
  });
}

/** The filters that can still narrow this list, each option with the number of results it would give. */
export function readFacets(products: ProductSummary[], { q, filters }: Pick<BrowseState, 'q' | 'filters'>): Facet[] {
  const units = products.flatMap((product): CatalogRow[] => product.sizes?.map((choice) => ({ key: choice.id, product, choice })) ?? [{ key: product.id, product }]);
  return FACET_NAMES.map((name) => {
    const { title, bySize, read, show } = FACETS[name];
    const values = [...new Set(units.map(read))].filter((value) => value !== undefined);
    if (bySize && name !== 'type') values.sort((left, right) => Number(left) - Number(right));
    else if (name === 'color' || name === 'style') values.sort();
    const narrows = values.length > 1 || (values.length === 1 && units.some((unit) => read(unit) === undefined));
    return { name, title, bySize, narrows, options: values.map((value) => ({ value, label: show(value), count: findRows(products, { q, filters: { ...filters, [name]: [value] } }).length, checked: Boolean(filters[name]?.includes(value)) })) };
  }).filter((facet) => facet.narrows || facet.options.some((option) => option.checked));
}
export function facetLabel(name: FacetName, value: string): string { return `${FACETS[name].bySize && name !== 'type' ? `${FACETS[name].title} ` : ''}${FACETS[name].show(value) ?? value}`; }
