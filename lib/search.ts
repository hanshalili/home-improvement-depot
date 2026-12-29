import { codeKey, plainCode } from './order-list';
import type { ShopItem } from './shop';
import type { Product } from './types';

type Searched = Pick<Product, 'name' | 'model' | 'category' | 'categoryName' | 'style' | 'colors'>;
/** What a search shows: a photo, a name and one short line. */
export interface SearchItem { slug: string; name: string; model?: string; colors?: string[]; note: string; kind: string; image: string; text: string }
/** A search worth suggesting, such as "cabinets in white", with a photo of one of its products. */
export interface SearchTerm { labels: string[]; image: string }
/** A cabinet code, such as W3030, whatever the color. */
export interface SearchCode { code: string; option: string; image: string }
export interface SearchIndex { items: SearchItem[]; terms: SearchTerm[]; codes?: SearchCode[] }

/** Fixtures are named by model number only, so this says what each one is. */
function kindOf({ name, model = name, category }: Searched): string {
  if (category !== 'fixtures') return '';
  if (/^FT-CZ/.test(model)) return 'shower set';
  return /^(FT|MT)-/.test(model) ? 'faucet' : 'sink';
}
// Other words customers use for the same things.
const ALSO: Record<string, string> = { sink: 'basin', faucet: 'tap', 'shower set': 'faucet', hardware: 'pull knob', flooring: 'luxury vinyl plank lvp', 'outdoor-living': 'patio furniture', Nickel: 'silver', Chrome: 'silver', 'Stainless steel': 'silver' };

const plain = (text: string) => text.toLowerCase().replace(/grey/g, 'gray');
export function searchText(product: Searched): string {
  const kind = kindOf(product), colors = product.colors ?? [];
  return plain([product.name, product.model, (product.model ?? product.name).replaceAll('-', ''), product.categoryName, product.style, ...colors, kind, ...[product.category, kind, ...colors].map((word) => ALSO[word])].filter(Boolean).join(' '));
}
const SMALL_WORDS = new Set(['a', 'and', 'for', 'in', 'of', 'the', 'with']);
/** The words to look for. "Sinks" also finds "sink". */
export const searchWords = (query: string): string[] => plain(query).split(/\s+/).filter((word) => word && !SMALL_WORDS.has(word)).map((word) => word.length > 3 ? word.replace(/([^s])s$/, '$1') : word);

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
  words = words.map((word) => word.length < 4 || items.some(({ text }) => text.includes(word)) ? word : [...known].find((other) => nearly(word, other)) ?? word);
  const scored = items.map((item) => ({ item, score: words.filter((word) => item.text.includes(word)).length }));
  const best = Math.max(0, ...scored.map(({ score }) => score));
  if (!best) return [];
  const hits = (text: string) => words.filter((word) => plain(text).includes(word)).length;
  const matches = scored.filter(({ score }) => score === best).map(({ item }) => item);
  // "Black cabinets" means the cabinets, not the black cabinet handles.
  const most = Math.max(...matches.map(({ kind }) => hits(kind)));
  return matches.filter(({ kind }) => hits(kind) === most).sort((left, right) => hits(`${right.name} ${right.note} ${right.model ?? ''}`) - hits(`${left.name} ${left.note} ${left.model ?? ''}`));
}

export function toSearchItem(product: Product): SearchItem {
  const kind = kindOf(product), [color] = product.colors ?? [];
  const note = kind ? `${product.colors?.length === 1 ? `${color} ` : ''}${kind}` : product.categoryName;
  return { slug: product.slug, name: product.name, model: product.model, colors: product.colors, note: note[0].toUpperCase() + note.slice(1), kind: kind || product.categoryName, image: product.images[0], text: searchText(product) };
}

const NOUNS: Record<string, string> = { cabinets: 'cabinets', countertops: 'countertops', flooring: 'flooring', hardware: 'cabinet handles', 'outdoor-living': 'outdoor furniture', sink: 'sinks', faucet: 'faucets', 'shower set': 'shower sets' };
/** Suggestions made only from what the store has, so every one of them leads to products. */
export function toSearchIndex(products: Product[]): SearchIndex {
  const groups = [...Map.groupBy(products, (product) => NOUNS[kindOf(product) || product.category])];
  const terms: SearchTerm[] = [], used = new Set<string>();
  const add = (labels: string[], from: Product[]) => {
    const { images: [image] } = from.find(({ images }) => !used.has(images[0])) ?? from[0];
    used.add(image);
    terms.push({ labels, image });
  };
  for (const [noun, own] of groups) add([noun], own);
  for (const [noun, own] of groups) {
    if (own[0].category === 'outdoor-living') continue;
    for (const [style, same] of Map.groupBy(own, (product) => product.style)) if (style) add([`${style.toLowerCase()} ${noun}`, `${noun} in ${style.toLowerCase()} style`], same);
    const colors = [...new Set(own.flatMap(({ colors = [] }) => colors))].filter((color) => !color.includes(' and '));
    for (const color of colors) {
      const word = color === 'Wood tones' ? 'wood' : color.toLowerCase();
      add([`${word} ${noun}`, `${noun} in ${word}`], own.filter((product) => product.colors?.includes(color)));
    }
  }
  return { items: products.map(toSearchItem), terms };
}

/** Each cabinet code once, because most colors share the same codes. */
export function searchCodes(items: ShopItem[]): SearchCode[] {
  const codes = new Map<string, SearchCode>();
  for (const { code, option, image } of items) if (code && option && !codes.has(codeKey(plainCode(code)))) codes.set(codeKey(plainCode(code)), { code: plainCode(code), option, image });
  return [...codes.values()];
}

export interface Suggestion { label: string; image: string; href: string }
export const searchHref = (query: string): string => `/search?q=${encodeURIComponent(query)}`;
const starts = (word: string, typed: string[]) => typed.filter((part) => plain(word).startsWith(part)).sort((left, right) => right.length - left.length)[0] ?? '';

/** Searches that begin with what was typed, then products. */
export function suggest({ items, terms, codes = [] }: SearchIndex, query: string, limit: number): Suggestion[] {
  const text = plain(query.trim()), typed = searchWords(query);
  if (!typed.length) return [];
  const found = terms.flatMap(({ labels, image }) => {
    const label = labels.find((one) => one.startsWith(text)) ?? labels.find((one) => typed.every((part) => one.split(' ').some((word) => word.startsWith(part))));
    return label ? [{ label, image, href: searchHref(label), first: label.startsWith(text) }] : [];
  }).sort((left, right) => Number(right.first) - Number(left.first)).map(({ label, image, href }) => ({ label, image, href }));
  // Many sinks and faucets share a name, so the model number tells them apart.
  const products = findProducts(items, query).map(({ slug, name, model, image }) => ({ label: model ? `${name} ${model}` : name, image, href: `/products/${slug}` }));
  const key = codeKey(query), coded = key.length > 1 && /\d/.test(key) ? codes.filter(({ code }) => codeKey(code).startsWith(key)).map(({ code, option, image }) => ({ label: `${code} ${option}`, image, href: searchHref(code) })) : [];
  return [...coded, ...found, ...products].slice(0, limit);
}
/** Splits a suggestion into what was typed and what the store adds, which is shown in bold. */
export function markTyped(label: string, query: string): { text: string; added: boolean }[] {
  const typed = searchWords(query);
  return label.split(/(\s+)/).filter(Boolean).flatMap((word) => {
    const { length } = starts(word, typed);
    return [{ text: word.slice(0, length), added: false }, { text: word.slice(length), added: true }].filter(({ text }) => text);
  });
}
