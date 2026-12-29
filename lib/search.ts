import type { Product } from './types';

type Searched = Pick<Product, 'name' | 'category' | 'categoryName' | 'style' | 'colors'>;
/** What a search shows: a photo, a name and one short line. */
export interface SearchItem { slug: string; name: string; note: string; image: string; text: string }

/** Fixtures are named by model number only, so this says what each one is. */
function kindOf({ name, category }: Searched): string {
  if (category !== 'fixtures') return '';
  if (/^FT-CZ/.test(name)) return 'shower set';
  return /^(FT|MT)-/.test(name) ? 'faucet' : 'sink';
}
// Other words customers use for the same things.
const ALSO: Record<string, string> = { sink: 'basin', faucet: 'tap', 'shower set': 'faucet', hardware: 'pull knob', flooring: 'luxury vinyl plank lvp', 'outdoor-living': 'patio furniture', Nickel: 'silver', Chrome: 'silver', 'Stainless steel': 'silver' };

const plain = (text: string) => text.toLowerCase().replace(/grey/g, 'gray');
export function searchText(product: Searched): string {
  const kind = kindOf(product), colors = product.colors ?? [];
  return plain([product.name, product.name.replaceAll('-', ''), product.categoryName, product.style, ...colors, kind, ...[product.category, kind, ...colors].map((word) => ALSO[word])].filter(Boolean).join(' '));
}
/** The words to look for. "Sinks" also finds "sink". */
export const searchWords = (query: string): string[] => plain(query).split(/\s+/).filter(Boolean).map((word) => word.length > 3 ? word.replace(/([^s])s$/, '$1') : word);

/** True when one letter was added, left out, changed or swapped with the next. */
function nearly(left: string, right: string): boolean {
  if (left === right || Math.abs(left.length - right.length) > 1) return false;
  let at = 0;
  while (at < left.length && left[at] === right[at]) at++;
  const [a, b] = [left.slice(at), right.slice(at)];
  return a.slice(1) === b.slice(1) || a.slice(1) === b || a === b.slice(1) || (a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2));
}

/** Products with every word first. If there are none, small typing mistakes are forgiven, then the closest products are shown. */
export function findProducts(items: SearchItem[], query: string): SearchItem[] {
  let words = searchWords(query);
  if (!words.length) return [];
  const known = new Set(items.flatMap(({ text }) => searchWords(text)));
  words = words.map((word) => word.length < 5 || items.some(({ text }) => text.includes(word)) ? word : [...known].find((other) => nearly(word, other)) ?? word);
  const scored = items.map((item) => ({ item, score: words.filter((word) => item.text.includes(word)).length }));
  const best = Math.max(0, ...scored.map(({ score }) => score));
  // Cabinets come before cabinet handles when someone looks for "cabinets".
  const rank = ({ name, note }: SearchItem) => { const hits = (text: string) => words.filter((word) => plain(text).includes(word)).length; return hits(`${name} ${note}`) * 10 + hits(note); };
  return best ? scored.filter(({ score }) => score === best).map(({ item }) => item).sort((left, right) => rank(right) - rank(left)) : [];
}

export function toSearchItem(product: Product): SearchItem {
  const kind = kindOf(product), [color] = product.colors ?? [];
  const note = kind ? `${product.colors?.length === 1 ? `${color} ` : ''}${kind}` : product.categoryName;
  return { slug: product.slug, name: product.name, note: note[0].toUpperCase() + note.slice(1), image: product.images[0], text: searchText(product) };
}
