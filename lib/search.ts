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

/** How many typing mistakes are forgiven in a word of this length. */
const forgiven = (length: number) => length < 3 ? 0 : length < 5 ? 1 : length < 9 ? 2 : 3;
/**
 * How many letters must be added, left out, changed or swapped to turn what was typed into a word, or into the start of it.
 * `whole` is the count against the complete word, `start` against its best beginning, so "caa" is one letter away from the start of "cabinet".
 */
function mistakes(typed: string, word: string, most: number): { whole: number; start: number } {
  let before: number[] = [], row = Array.from({ length: word.length + 1 }, (_, at) => at);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      const same = typed[i - 1] === word[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + same);
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > most) return { whole: Infinity, start: Infinity };
    before = row; row = next;
  }
  return { whole: row[word.length], start: Math.min(...row) };
}

/** Every word the shop uses, with how many products and suggestions use it. */
export type Vocabulary = Map<string, number>;
export function vocabularyOf(texts: string[]): Vocabulary {
  const words: Vocabulary = new Map();
  for (const text of texts) for (const word of new Set(searchWords(text.replace(/[^\p{L}\p{N}\s-]/gu, ' ')))) words.set(word, (words.get(word) ?? 0) + 1);
  return words;
}
/**
 * The word the shop uses that was most likely meant. A word that already begins one of the shop's words is left alone,
 * and so is anything with a number in it, so a guess never replaces a product code.
 */
export function meant(typed: string, words: Vocabulary): string {
  const most = forgiven(typed.length);
  if (!most || /\d/.test(typed)) return typed;
  let best = typed, bestScore = Infinity;
  for (const [word, uses] of words) {
    if (word.startsWith(typed)) return typed;
    if (/\d/.test(word) || word.length < typed.length - most) continue;
    const { whole, start } = mistakes(typed, word, most), count = Math.min(whole, start);
    // Two mistakes are only forgiven when the first letter is right.
    if (count > most || (count > 1 && word[0] !== typed[0])) continue;
    // The start of a longer word is a weaker sign than a whole word, so it gets one mistake fewer.
    if (whole > count && count > Math.max(1, most - 1)) continue;
    // Fewest mistakes first, then a complete word before the start of a longer one, then the word the shop uses most.
    const score = count * 4 + (whole === count ? 0 : 1) + (word[0] === typed[0] ? 0 : 1) + 1 / (uses + 1);
    if (score < bestScore) { best = word; bestScore = score; }
  }
  return best;
}

const vocabularies = new WeakMap<SearchItem[], Vocabulary>();
function vocabularyFor(items: SearchItem[]): Vocabulary {
  if (!vocabularies.has(items)) vocabularies.set(items, vocabularyOf(items.map(({ text }) => text)));
  return vocabularies.get(items)!;
}

/** Products with every word first. If there are none, small typing mistakes are forgiven, then the closest products are shown. */
export function findProducts(items: SearchItem[], query: string): SearchItem[] {
  let words = searchWords(query);
  if (!words.length) return [];
  const known = vocabularyFor(items);
  words = words.map((word) => items.some(({ text }) => text.includes(word)) ? word : meant(word, known));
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

const indexWords = new WeakMap<SearchIndex, Vocabulary>();
/** What was typed with each misspelled or half-typed word replaced by the shop's word, such as "caa" by "cabinet". */
export function meantQuery(index: SearchIndex, query: string): string {
  if (!indexWords.has(index)) indexWords.set(index, vocabularyOf([...index.items.map(({ text }) => text), ...index.terms.flatMap(({ labels }) => labels), ...(index.codes ?? []).map(({ option }) => plain(option))]));
  const words = indexWords.get(index)!;
  return plain(query.trim()).split(/\s+/).map((word) => SMALL_WORDS.has(word) ? word : meant(searchWords(word)[0] ?? word, words) === (searchWords(word)[0] ?? word) ? word : meant(searchWords(word)[0], words)).join(' ');
}

/** Codes that begin with what was typed, then searches, then sizes named that way, then products. Words are finished and typing mistakes forgiven. */
export function suggest(index: SearchIndex, typedQuery: string, limit: number): Suggestion[] {
  const { items, terms, codes = [] } = index;
  if (!searchWords(typedQuery).length) return [];
  const key = codeKey(typedQuery), coded = key.length > 1 && /\d/.test(key) ? codes.filter(({ code }) => codeKey(code).startsWith(key)).map(({ code, option, image }) => ({ label: `${code} ${option}`, image, href: searchHref(code) })) : [];
  const query = meantQuery(index, typedQuery), text = plain(query.trim()), typed = searchWords(query);
  const found = terms.flatMap(({ labels, image }) => {
    const label = labels.find((one) => one.startsWith(text)) ?? labels.find((one) => typed.every((part) => one.split(' ').some((word) => word.startsWith(part))));
    return label ? [{ label, image, href: searchHref(label), first: label.startsWith(text) }] : [];
  }).sort((left, right) => Number(right.first) - Number(left.first)).map(({ label, image, href }) => ({ label, image, href }));
  // Many sinks and faucets share a name, so the model number tells them apart.
  const products = findProducts(items, query).map(({ slug, name, model, image }) => ({ label: model ? `${name} ${model}` : name, image, href: `/products/${slug}` }));
  // "Vanity" or "sink base" finds the cabinet sizes called that.
  const named = coded.length ? [] : codes.filter(({ option }) => typed.every((part) => plain(option).split(/[^a-z0-9]+/).some((word) => word.startsWith(part)))).map(({ code, option, image }) => ({ label: `${code} ${option}`, image, href: searchHref(code) }));
  const seen = new Set<string>();
  return [...coded, ...found, ...(found.length || products.length ? named.slice(0, 3) : named), ...products].filter(({ href }) => !seen.has(href) && Boolean(seen.add(href))).slice(0, limit);
}
/** Splits a suggestion into what was typed and what the store adds, which is shown in bold. */
export function markTyped(label: string, query: string): { text: string; added: boolean }[] {
  const typed = searchWords(query);
  return label.split(/(\s+)/).filter(Boolean).flatMap((word) => {
    const { length } = starts(word, typed);
    return [{ text: word.slice(0, length), added: false }, { text: word.slice(length), added: true }].filter(({ text }) => text);
  });
}
