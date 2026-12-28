import type { Product, ProductSummary } from './types';

export const PAGE_SIZE = 24;
export const SORTS = { featured: 'Featured', 'name-asc': 'Name: A to Z', 'name-desc': 'Name: Z to A' } as const;
export type Sort = keyof typeof SORTS;

export interface BrowseState { q: string; category: string; style: string; color: string; sort: Sort; pages: number; }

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

export function summarize(products: Product[]): ProductSummary[] {
  return products.map((product) => ({ id: product.id, slug: product.slug, name: product.name, category: product.category, categoryName: product.categoryName, style: product.style, images: product.images.slice(0, 1), color: colorOf(product) }));
}

export function readBrowseState(params: { get(name: string): string | null }, defaultCategory: string): BrowseState {
  const category = params.get('category');
  const sort = params.get('sort');
  const pages = Number(params.get('pages'));
  return {
    q: (params.get('q') || '').slice(0, 200),
    category: category === 'all' ? '' : category || defaultCategory,
    style: params.get('style') || '',
    color: params.get('color') || '',
    sort: sort && Object.hasOwn(SORTS, sort) ? sort as Sort : 'featured',
    pages: Number.isInteger(pages) && pages > 0 ? Math.min(pages, 100) : 1,
  };
}

export function writeBrowseState(state: BrowseState, defaultCategory: string): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.category !== defaultCategory) params.set('category', state.category || 'all');
  if (state.style) params.set('style', state.style);
  if (state.color) params.set('color', state.color);
  if (state.sort !== 'featured') params.set('sort', state.sort);
  if (state.pages > 1) params.set('pages', String(state.pages));
  return params.toString();
}

/** Every word must appear, in any order, so "shaker white" finds "White Shaker". */
export function filterProducts(products: ProductSummary[], state: BrowseState): ProductSummary[] {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = products.filter((product) => {
    if (state.category && product.category !== state.category) return false;
    if (state.style && product.style !== state.style) return false;
    if (state.color && product.color !== state.color) return false;
    const text = `${product.name} ${product.categoryName} ${product.style || ''} ${product.color || ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  if (state.sort === 'featured') return matches;
  const direction = state.sort === 'name-asc' ? 1 : -1;
  return matches.sort((left, right) => direction * left.name.localeCompare(right.name, 'en-US', { numeric: true }));
}
