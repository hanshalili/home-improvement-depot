import type { Locale } from './i18n';
import { codeKey, plainCode } from './order-list';
import { isPlainSize } from './shop';
import type { ShopItem } from './shop';
import type { Product } from './types';

type Searched = Pick<Product, 'name' | 'model' | 'category' | 'categoryName' | 'style' | 'colors'>;
/** What a search shows: a photo, a name and one short line. */
export interface SearchItem { slug: string; name: string; model?: string; colors?: string[]; note: string; kind: string; image: string; text: string; /** Its photo fills its frame. */ fills?: boolean }
/** A search worth suggesting, such as "cabinets in white", with a photo of one of its products. */
export interface SearchTerm { labels: string[]; image: string }
/** A cabinet code, such as W3030, whatever the color. `words` are other names for the same kind. */
export interface SearchCode { code: string; option: string; image: string; words?: string }
/** A page of the website that answers a question, such as store hours. `words` are the other things people type for it. */
export interface SearchPage { label: string; href: string; words: string }
export interface SearchIndex { items: SearchItem[]; terms: SearchTerm[]; codes?: SearchCode[]; pages?: SearchPage[] }
export const PAGE_IMAGE = '/media/hero-showroom.jpg';
/** Where the browser gets the list. Each language has its own address. */
export const searchList = (locale: Locale): string => locale === 'es' ? '/api/search?lang=es' : '/api/search';
/** The pages worth finding by search. `policies` is true once the store has written its delivery or returns terms. */
export function sitePages(shop: boolean, policies: boolean): SearchPage[] {
  const service = 'delivery deliver shipping ship pickup pick up returns return refund exchange policy';
  return [
    { label: 'Store hours and directions', href: '/contact', words: `hours open opening closed close time today weekend saturday sunday address directions location located map where phone number call email contact showroom visit store ${policies ? '' : service}` },
    ...(policies ? [{ label: 'Delivery and returns', href: '/delivery-returns', words: service }] : []),
    { label: 'Free design services', href: '/design-services', words: 'design designer kitchen bathroom island layout measure measurement plan planning remodel appointment consultation' },
    { label: 'Request a quote', href: '/quote', words: 'quote price prices pricing estimate cost how much' },
    ...(shop ? [
      { label: 'Order by code', href: '/order', words: 'order code codes sku quick fast contractor' },
      { label: 'Send us your list', href: '/send-list', words: 'list upload spreadsheet takeoff file contractor' },
      { label: 'Saved orders', href: '/orders', words: 'saved save reorder again history previous job' },
      { label: 'Report a problem', href: '/report-problem', words: 'problem damaged damage missing wrong broken claim issue' },
    ] : []),
    { label: 'Our story', href: '/about', words: 'about story company who' },
  ];
}
const wordsIn = (text: string) => plain(text).split(/[^a-z0-9]+/).filter(Boolean);
/** Pages where every word that was typed begins one of the page's words. */
function findPages(pages: SearchPage[], query: string): SearchPage[] {
  const typed = searchWords(query);
  return typed.length ? pages.filter(({ label, words }) => { const own = wordsIn(`${label} ${words}`); return typed.every((part) => own.some((word) => word.startsWith(part))); }) : [];
}
/** Everyday names for a kind of cabinet size. */
const SIZES_ALSO: [RegExp, string][] = [[/\bWall\b/, 'upper'], [/\bBase\b/, 'lower'], [/\bPantry\b/, 'tall'], [/\bVanity\b/, 'bathroom'], [/\bWaste Bin\b/, 'trash can garbage rollout'], [/\bSpice Rack\b/, 'rollout'], [/\bFarm Sink\b/, 'farmhouse apron']];
/** Everything a size is called. All of them are cabinets, also a "Sink Base". */
const sizeNames = ({ option, words = '' }: SearchCode) => plain(`${option} ${words} cabinet ${SIZES_ALSO.flatMap(([kind, also]) => kind.test(`${option} ${words}`) ? [also] : []).join(' ')}`);
/** Words that say how a size is measured or where it goes, so its name does not need them. */
const AROUND = new Set('inch inche wide width size kitchen bathroom bath pulgada ancho tamano medida cocina bano'.split(' '));
/** Words in the name of a size that on their own mean another thing. A screen door shares only the door with a "Full Door Base". */
const NOT_ALONE = new Set(['blind', 'door', 'puerta']);
/** A width, a height or a depth. Longer numbers belong to a code. */
const isSize = (word: string) => /^\d{1,2}$/.test(word);
/** "30x36", `30" x 36"` and "30 by 36" are two numbers, and "30in" is one. */
const measures = (query: string) => query.replace(/(\d)\s*(?:["”″]|''|in(?:ch(?:es)?)?\b)/gi, '$1 ').replace(/(\d)\s*(?:x|×|by|por)\s*(?=\d)/gi, '$1 ');
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** The words to look for in the sizes. A "3 drawer base" is a three-drawer base, not one that is 3 inches wide. */
const sizeWords = (query: string) => searchWords(measures(query).replace(/\b(?:pull|roll|slide)[\s-]*out\b/gi, 'rollout').replace(/\b\d(?=[\s-]*(?:drawer|caj[oó]n))/gi, (count) => COUNTS[Number(count)])).flatMap(wordsIn);
/**
 * Cabinet sizes that are what was typed, such as "vanity", "sink base 36" or "wall cabinet 30x36", the plainest first.
 * They are `complete` when they are all of it. Otherwise they are the closest ones, as the vanities are for "double vanity".
 */
function findNamed(codes: SearchCode[], query: string): { sizes: SearchCode[]; complete: boolean } {
  const typed = sizeWords(query), words = typed.filter((word) => !isSize(word)), numbers = typed.filter(isSize), need = words.filter((word) => !AROUND.has(word));
  const named = codes.map((code) => {
    const own = wordsIn(sizeNames(code)), name = code.option.replace(/\(.*\)/, ''), hit = words.filter((part) => own.some((word) => word.startsWith(part)));
    return {
      code, size: name.match(/\d+/g) ?? [], all: need.every((word) => hit.includes(word)),
      hits: hit.some((word) => need.includes(word) && !NOT_ALONE.has(word)) ? hit.length : 0,
      more: wordsIn(name).filter((word) => !isSize(word) && !words.some((part) => word.startsWith(part))).length,
    };
  }).sort((left, right) => left.more - right.more);
  const best = Math.max(0, ...named.map(({ hits }) => hits)), near = named.filter(({ hits }) => hits === best);
  const fits: ((size: string[]) => boolean)[] = [
    // The width comes first, as in "30 x 36".
    (size) => numbers.every((number, at) => size[at] === number),
    // A depth, or the height of a base, is not in the name.
    (size) => numbers.every((number, at) => size[at] === number || (at > 0 && at >= size.length)),
    (size) => numbers.every((number) => size.includes(number)),
    // The start of a number that is still being typed.
    (size) => numbers.every((number) => size.some((one) => one.startsWith(number))),
  ];
  const fitting = fits.map((fit) => near.filter(({ size }) => fit(size))).find(({ length }) => length);
  if (need.length ? !best : !numbers.length || !fitting) return { sizes: [], complete: false };
  return { sizes: (fitting ?? near).map(({ code }) => code), complete: Boolean(fitting?.some(({ all }) => all)) };
}

/** Fixtures are named by model number only, so this says what each one is. */
export function kindOf({ name, model = name, category }: Pick<Searched, 'name' | 'model' | 'category'>): string {
  if (category !== 'fixtures') return '';
  if (/^FT-CZ/.test(model)) return 'shower set';
  return /^(FT|MT)-/.test(model) ? 'faucet' : 'sink';
}
// Other words customers use for the same things.
const ALSO: Record<string, string> = { countertops: 'top slab', sink: 'basin', faucet: 'tap', 'shower set': 'faucet', hardware: 'pull knob', flooring: 'luxury vinyl plank lvp', 'outdoor-living': 'patio furniture', Nickel: 'silver', Chrome: 'silver', 'Stainless steel': 'silver' };

// "A001+", "A+001" and "A001" are the same floor, however it is typed, and few people type the accent in "níquel".
export const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/grey/g, 'gray').replace(/\b([a-z])\+?(\d+)\+?/g, '$1$2');
export function searchText(product: Searched): string {
  const kind = kindOf(product), colors = product.colors ?? [];
  return plain([product.name, product.model, (product.model ?? product.name).replaceAll('-', ''), product.categoryName, product.style, ...colors, kind, ...[product.category, kind, ...colors].map((word) => ALSO[word])].filter(Boolean).join(' '));
}
const SMALL_WORDS = new Set(['a', 'and', 'for', 'in', 'of', 'the', 'with']);
/** More small words, in questions and in Spanish. On its own one of these can still be the start of another word, as "do" is of "door" and "el" of "Elegant Glacier". */
const SMALL_BESIDE_OTHERS = new Set('are do does have is on out to what you your al color con cuanto de del el en estan hacen la las los mi o para por que su tienen un una y'.split(' '));
/** "Gris" is one gray thing, not many, and blue is not the beginning of "azulejo", a tile. */
const ONE_OF = new Map([['gris', 'gris'], ['grises', 'gris'], ['azules', 'azul'], ['vanities', 'vanity'], ['pantries', 'pantry'], ['shelves', 'shelf']]);
/** What was typed without commas, question marks and the like. "34.5", "1/4" and "A+" keep theirs. */
const separate = (query: string) => plain(query).replace(/[,;:!?¿¡()&]|\.(?!\d)|\/(?!\d)|([a-z])\//g, '$1 ').trim().split(/\s+/);
/** The words to look for. "Sinks" also finds "sink". */
export function searchWords(query: string): string[] {
  const words = separate(query).filter((word) => word && !SMALL_WORDS.has(word)), main = words.filter((word) => !SMALL_BESIDE_OTHERS.has(word));
  return (main.length ? main : words).map((word) => ONE_OF.get(word) ?? (word.length > 3 ? word.replace(/([^s])s$/, '$1') : word));
}

/** Words for other things, in English and in Spanish, a letter or two away from the shop's own. They are never taken for a mistake, so "cortina", a curtain, does not find "cocina". */
const OTHER_THINGS = new Set('back bar big blind block cap cast clay closet coat door flood floating garage gas glass good hall long mat mop more mud pole pool pot red rock rod satin shell shoe spa spc tan tar tin toe tree vase wax wire aire ayuda banera cama campana cerca cerradura clavo cobre cortina dueno estante foco hora horno lona loseta maceta malla morado muestra pala parrilla pasto pino reja rojo rosa sierra sol tablero tarjeta tina'.split(' '));
/** How many typing mistakes are forgiven in a word of this length. */
const forgiven = (length: number) => length < 3 ? 0 : length < 8 ? 1 : 2;
/** Pairs of letters that sound alike, as in "pizo" for "piso", and pairs that are next to each other on the keyboard. */
const ALIKE = new Set('sz zs bv vb ck kc cs sc iy yi gj jg mn nm ei ie ao oa'.split(' ')), BESIDE = new Set<string>();
['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((row, at, rows) => [...row].forEach((key, place) => {
  for (const next of [row[place + 1], rows[at + 1]?.[place], rows[at + 1]?.[place - 1]]) if (next) BESIDE.add(key + next).add(next + key);
}));
/**
 * How many letters must be added, left out, changed or swapped to turn what was typed into a word, or into the start of it.
 * `whole` is the count against the complete word, `start` against its best beginning, so "countr" is one letter away from the start of "countertop".
 * A short word is close to many others, so there only common slips count as one: a letter left out, doubled, swapped, or close to the right one.
 */
function mistakes(typed: string, word: string, most: number): { whole: number; start: number } {
  const short = typed.length < 6;
  let before: number[] = [], row = Array.from({ length: word.length + 1 }, (_, at) => at);
  for (let i = 1; i <= typed.length; i++) {
    const extra = short && typed[i - 1] !== typed[i - 2] ? 2 : 1, next = [row[0] + extra];
    for (let j = 1; j <= word.length; j++) {
      const pair = typed[i - 1] + word[j - 1], same = pair[0] === pair[1] ? 0 : short && !ALIKE.has(pair) && !BESIDE.has(pair) ? 2 : 1;
      next[j] = Math.min(row[j] + extra, next[j - 1] + 1, row[j - 1] + same);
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
  if (!most || /\d/.test(typed) || OTHER_THINGS.has(typed)) return typed;
  let best = typed, bestScore = Infinity;
  for (const [word, uses] of words) {
    if (word.startsWith(typed)) return typed;
    if (/\d/.test(word) || word.length < typed.length - most) continue;
    const { whole, start } = mistakes(typed, word, most), count = Math.min(whole, start);
    // The first letter is right, sounds the same, as in "kabinet", or changed places with the second one.
    if (count > most || !(word[0] === typed[0] || ALIKE.has(typed[0] + word[0]) || (word[0] === typed[1] && word[1] === typed[0]))) continue;
    // The start of a longer word is a weaker sign than a whole word, so it gets one mistake fewer.
    if (whole > count && count > Math.max(1, most - 1)) continue;
    // Fewest mistakes first, then a complete word before the start of a longer one, then the word the shop uses most.
    const score = count * 4 + (whole === count ? 0 : 1) + (word[0] === typed[0] ? 0 : 1) + 1 / (uses + 1);
    if (score < bestScore) { best = word; bestScore = score; }
  }
  return best;
}

/**
 * Whether a text has a word. Words count from their first letter, so "door" is not in "outdoor". A short number is a size and stands on its own.
 * Any part of a longer code counts, with or without its dashes. A short one, such as "B36", is not a part of "FT-ZYB3603-BL".
 */
function has(text: string, word: string): boolean {
  if (isSize(word)) return new RegExp(`(?:^|[^a-z0-9])${word}(?:[^a-z0-9]|$)`).test(text);
  if (/^\d|\d.*-|-.*\d/.test(word) || (word.length > 4 && /\d/.test(word))) return text.includes(word) || text.includes(word.replaceAll('-', ''));
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) if (!/[a-z0-9]/.test(text[at - 1] ?? '')) return true;
  return false;
}
/**
 * The products with the most of these words. "SRZ 12" is the code SRZ12, when the shop has one.
 * They are `complete` when one has every word that matters and is the thing itself, as a handle is not for "gabinete de cajones".
 */
function findProducts(items: SearchItem[], query: string): { products: SearchItem[]; complete: boolean } {
  const words = searchWords(plain(measures(query)).replace(/\b([a-z]{1,4})[\s-]+(\d+)\b/g, (typed, letters: string, digits: string) => items.some(({ text }) => has(text, letters + digits)) ? letters + digits : typed));
  const hits = (text: string) => words.filter((word) => has(text, word)).length, things = words.filter((word) => !isSize(word) && !AROUND.has(word));
  // Sharing only a number is not close, so "vanity 30" does not show the sinks that are 30 inches wide.
  const scored = items.map((item) => ({ item, score: !things.length || things.some((word) => has(item.text, word)) ? hits(item.text) : 0 }));
  const best = Math.max(0, ...scored.map(({ score }) => score));
  if (!best) return { products: [], complete: false };
  const matches = scored.filter(({ score }) => score === best).map(({ item }) => item);
  // "Black cabinets" means the cabinets, not the black cabinet handles.
  const most = Math.max(...matches.map(({ kind }) => hits(plain(kind)))), named = ({ name, note, model = '' }: SearchItem) => hits(plain(`${name} ${note} ${model}`));
  // Products are named by their width, so what comes after it, as in "33 x 22", does not have to be there.
  const [, ...beyond] = words.filter(isSize), need = words.filter((word) => !AROUND.has(word) && !beyond.includes(word));
  return { products: matches.filter(({ kind }) => hits(plain(kind)) === most).sort((left, right) => named(right) - named(left)), complete: most > 0 && matches.some(({ text }) => need.every((word) => has(text, word))) };
}
/** More sizes than this are too many to choose from, unless a width or a height was typed. */
const MANY_SIZES = 30;
/**
 * Everything a search finds: pages that answer the question, cabinet sizes called what was typed, and the products with the most of its words.
 * Typing mistakes are forgiven first, with all the words the shop uses, so "wall" stays "wall" and does not become "walnut".
 */
export function searchResults(index: SearchIndex, typedQuery: string): { pages: SearchPage[]; sizes: SearchCode[]; products: SearchItem[] } {
  const { items, codes = [], pages = [] } = index, key = codeKey(typedQuery);
  if (!searchWords(typedQuery).length) return { pages: [], sizes: [], products: [] };
  const begun = key.length > 1 ? codes.filter(({ code }) => codeKey(code).startsWith(key)) : [];
  // "W30" and "VSB" begin a code, and none of the shop's words.
  if (begun.length && (/\d/.test(key) || ![...vocabularyFor(index).keys()].some((word) => word.startsWith(key)))) return { pages: [], sizes: begun, products: [] };
  const query = meantQuery(index, typedQuery), answers = findPages(pages, query), found = findProducts(items, query), named = findNamed(codes, query);
  // "Sink" is a product. "Sink base 36" is a size, and the closest products follow. "Wall" is a kind with too many sizes, so the cabinets themselves are the better start.
  const few = named.sizes.length <= MANY_SIZES || (named.complete && /\d/.test(query));
  const sizes = few && !found.complete && (named.complete || !found.products.length) ? named.sizes : [];
  const products = !found.products.length && !few && named.complete ? findProducts(items, 'cabinet').products : found.products;
  return { pages: answers, sizes, products };
}

export function toSearchItem(product: Product): SearchItem {
  const kind = kindOf(product), [color] = product.colors ?? [];
  const note = kind ? `${product.colors?.length === 1 ? `${color} ` : ''}${kind}` : product.categoryName;
  return { slug: product.slug, name: product.name, model: product.model, colors: product.colors, note: note[0].toUpperCase() + note.slice(1), kind: kind || product.categoryName, image: product.images[0], text: searchText(product) };
}

/** How a language names what the search shows. */
export interface SearchNames { item: (product: Product) => SearchItem; noun: (product: Product) => string; style: (noun: string, style: string) => string[]; color: (noun: string, color: string) => string[] }
const NOUNS: Record<string, string> = { cabinets: 'cabinets', countertops: 'countertops', flooring: 'flooring', hardware: 'cabinet handles', 'outdoor-living': 'outdoor furniture', sink: 'sinks', faucet: 'faucets', 'shower set': 'shower sets' };
const ENGLISH: SearchNames = {
  item: toSearchItem,
  noun: (product) => NOUNS[kindOf(product) || product.category],
  style: (noun, style) => [`${style.toLowerCase()} ${noun}`, `${noun} in ${style.toLowerCase()} style`],
  color: (noun, color) => { const word = color === 'Wood tones' ? 'wood' : color.toLowerCase(); return [`${word} ${noun}`, `${noun} in ${word}`]; },
};
/** Suggestions made only from what the store has, so every one of them leads to products. */
export function toSearchIndex(products: Product[], names: SearchNames = ENGLISH): SearchIndex {
  const groups = [...Map.groupBy(products, names.noun)];
  const terms: SearchTerm[] = [], used = new Set<string>();
  const add = (labels: string[], from: Product[]) => {
    const { images: [image] } = from.find(({ images }) => !used.has(images[0])) ?? from[0];
    used.add(image);
    terms.push({ labels, image });
  };
  for (const [noun, own] of groups) add([noun], own);
  for (const [noun, own] of groups) {
    if (own[0].category === 'outdoor-living') continue;
    for (const [style, same] of Map.groupBy(own, (product) => product.style)) if (style) add(names.style(noun, style), same);
    const colors = [...new Set(own.flatMap(({ colors = [] }) => colors))].filter((color) => !color.includes(' and '));
    for (const color of colors) add(names.color(noun, color), own.filter((product) => product.colors?.includes(color)));
  }
  return { items: products.map(names.item), terms };
}

/** A countertop's sizes have SKUs of their own, such as "FS-1112-26". Typing one finds the color. */
export function withSizeCodes(items: SearchItem[], shopItems: ShopItem[]): SearchItem[] {
  const codes = Map.groupBy(shopItems.filter((item) => item.code && isPlainSize(item)), ({ href }) => href.split('?')[0]);
  return items.map((item) => { const own = codes.get(`/products/${item.slug}`); return own ? { ...item, text: `${item.text} ${own.map(({ code }) => `${plain(code!)} ${plain(code!).replaceAll('-', '')}`).join(' ')}` } : item; });
}

/** Each cabinet code once, because most colors share the same codes. */
export function searchCodes(items: ShopItem[]): SearchCode[] {
  const codes = new Map<string, SearchCode>();
  for (const { code, option, image } of items) if (code && option && !isPlainSize({ option }) && !codes.has(codeKey(plainCode(code)))) codes.set(codeKey(plainCode(code)), { code: plainCode(code), option, image });
  return [...codes.values()];
}

export interface Suggestion { label: string; image: string; href: string }
export const searchHref = (query: string): string => `/search?q=${encodeURIComponent(query)}`;
const starts = (word: string, typed: string[]) => typed.filter((part) => plain(word).startsWith(part)).sort((left, right) => right.length - left.length)[0] ?? '';

const indexWords = new WeakMap<SearchIndex, Vocabulary>();
function vocabularyFor(index: SearchIndex): Vocabulary {
  if (!indexWords.has(index)) indexWords.set(index, vocabularyOf([...index.items.map(({ text }) => text), ...index.terms.flatMap(({ labels }) => labels), ...(index.codes ?? []).map(sizeNames), ...(index.pages ?? []).map(({ label, words }) => `${label} ${words}`)]));
  return indexWords.get(index)!;
}
/** What was typed with each misspelled or half-typed word replaced by the shop's word, such as "caa" by "cabinet". */
export function meantQuery(index: SearchIndex, query: string): string {
  const words = vocabularyFor(index);
  return separate(query).map((word) => SMALL_WORDS.has(word) || SMALL_BESIDE_OTHERS.has(word) ? word : meant(searchWords(word)[0] ?? word, words) === (searchWords(word)[0] ?? word) ? word : meant(searchWords(word)[0], words)).join(' ');
}

/** Searches that begin with what was typed, then what the results page shows for it. Words are finished and typing mistakes forgiven. */
export function suggest(index: SearchIndex, typedQuery: string, limit: number): Suggestion[] {
  const query = meantQuery(index, typedQuery), text = plain(query), typed = searchWords(query), { pages, sizes, products } = searchResults(index, typedQuery);
  if (!typed.length) return [];
  const found = index.terms.flatMap(({ labels, image }) => {
    const label = labels.find((one) => plain(one).startsWith(text)) ?? labels.find((one) => typed.every((part) => plain(one).split(' ').some((word) => word.startsWith(part))));
    return label ? [{ label, image, href: searchHref(label), first: plain(label).startsWith(text) }] : [];
  }).sort((left, right) => Number(right.first) - Number(left.first)).map(({ label, image, href }) => ({ label, image, href }));
  // Many sinks and faucets share a name, so the model number tells them apart.
  const near = products.map(({ slug, name, model, image }) => ({ label: model ? `${name} ${model}` : name, image, href: `/products/${slug}` }));
  const named = sizes.map(({ code, option, image }) => ({ label: `${code} ${option}`, image, href: searchHref(code) }));
  const answers = pages.slice(0, 2).map(({ label, href }) => ({ label, image: PAGE_IMAGE, href }));
  const seen = new Set<string>();
  return [...found.slice(0, Math.max(1, limit - answers.length)), ...answers, ...named, ...near].filter(({ href }) => !seen.has(href) && Boolean(seen.add(href))).slice(0, limit);
}
/** Splits a suggestion into what was typed and what the store adds, which is shown in bold. */
export function markTyped(label: string, query: string): { text: string; added: boolean }[] {
  const typed = searchWords(query);
  return label.split(/(\s+)/).filter(Boolean).flatMap((word) => {
    const { length } = starts(word, typed);
    return [{ text: word.slice(0, length), added: false }, { text: word.slice(length), added: true }].filter(({ text }) => text);
  });
}
