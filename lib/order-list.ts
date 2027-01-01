import type { ShopItem } from './shop';

export const MAX_ORDER_TEXT = 10_000;
export const MAX_ORDER_ROWS = 100;
/** Codes are compared without spaces, dashes or capitals, so "db15 3" and "DB15-3" are the same. */
export const codeKey = (code: string): string => code.toLowerCase().replace(/[^a-z0-9]/g, '');

/** One way to read a line. `sure` is false when a loose number could belong to the code or be the quantity. */
export interface Guess { code: string; quantity: number; sure: boolean }
export interface OrderEntry { text: string; guesses: Guess[] }

// Customers write their lists in English or in Spanish.
const UNIT = 'ea|each|pcs?|pieces?|c/u|pzs?|pzas?|piezas?', QTY = String.raw`(?:qty|cant(?:idad)?)\.?:?`;
const COUNT = String.raw`(\d{1,3})\s*(?:${UNIT})?\.?`;
const ONLY_COUNT = new RegExp(String.raw`^(?:x|×|${QTY})?\s*${COUNT}$`, 'i');
const HEADINGS = /^(?:(?:code|item|sku|model|product|description|name|size|qty|quantity|count|#|c[oó]digo|art[ií]culo|modelo|producto|descripci[oó]n|nombre|tamaño|medida|cantidad|cant|piezas)[\s,;:.]*)+$/i;

function readLine(text: string): Guess[] {
  const guess = (code: string, count: string | number, sure = true): Guess => ({ code, quantity: Number(count), sure });
  const clear = [
    [new RegExp(String.raw`^(\d{1,3})\s*(?:x|×|\*|of|de|(?:${UNIT})\.?\s+(?:of|de)|(?:${UNIT}))\.?\s+(.+)$`, 'i'), 2, 1],
    [new RegExp(String.raw`^(.+?)\s+(?:x|×|\*|${QTY}|=|:|-|–)\s*${COUNT}$`, 'i'), 1, 2],
    [new RegExp(String.raw`^(.+?)\s*(?:×|\*|=|:)\s*${COUNT}$`, 'i'), 1, 2],
    [/^(.+?)\s*\(\s*x?\s*(\d{1,3})\s*\)$/i, 1, 2],
    [new RegExp(String.raw`^(.+?)\s+(\d{1,3})\s*(?:${UNIT})\.?$`, 'i'), 1, 2],
  ] as const;
  for (const [pattern, code, count] of clear) {
    const match = pattern.exec(text);
    if (match) return [guess(match[code], match[count])];
  }
  const after = /^(.+?)\s+(\d{1,3})$/.exec(text), before = /^(\d{1,3})\s+(.+)$/.exec(text), joined = /^(.+?\d\+?)x(\d{1,3})$/i.exec(text);
  return [
    ...(after ? [guess(after[1], after[2])] : []), ...(before ? [guess(before[2], before[1])] : []), ...(joined ? [guess(joined[1], joined[2])] : []),
    guess(text, 1, !after && !before),
  ];
}

/** A row copied from a spreadsheet: the code can be in any column, and a column with only a number is the quantity. */
function readCells(cells: string[]): Guess[] {
  const counts = cells.filter((cell) => ONLY_COUNT.test(cell)).map((cell) => Number(ONLY_COUNT.exec(cell)![1]));
  return cells.filter((cell) => cell && !ONLY_COUNT.test(cell)).flatMap((code) => counts.length ? counts.map((quantity) => ({ code, quantity, sure: counts.length === 1 })) : readLine(code));
}

/** Splits what a customer typed or pasted into lines. Commas and semicolons also separate products, unless one only adds the quantity. */
export function readOrderText(text: string): OrderEntry[] {
  return text.split(/\r?\n/).flatMap((raw) => {
    const line = raw.trim().replace(/^[•*–-]\s*/, '').replace(/^\d{1,3}[.)]\s+/, '');
    if (!line || HEADINGS.test(line)) return [];
    if (line.includes('\t')) return [{ text: line.replace(/\s*\t\s*/g, '  '), guesses: readCells(line.split('\t').map((cell) => cell.trim())) }];
    const parts = line.split(/[,;]/).map((part) => part.trim()).filter(Boolean);
    const countFirst = parts.length > 1 && ONLY_COUNT.test(parts[0]);
    const joined: string[] = [];
    for (let index = 0; index < parts.length; index++) {
      const count = ONLY_COUNT.exec(parts[index])?.[1];
      if (!count) joined.push(parts[index]);
      else if (countFirst && parts[index + 1]) joined.push(`${parts[++index]} x ${count}`);
      else if (joined.length) joined[joined.length - 1] += ` x ${count}`;
      else joined.push(parts[index]);
    }
    return joined.map((part) => ({ text: part, guesses: readLine(part) }));
  }).map((entry) => ({ ...entry, guesses: entry.guesses.filter(({ code, quantity }) => quantity > 0 && codeKey(code)) }));
}

/** Some lines sell a cabinet as a door and a box, such as "SG-W3030-F + W3030-B". Everyone calls that a W3030. */
export function plainCode(code: string): string {
  const [, front, box] = /^(.+)-F \+ (.+)-B$/i.exec(code) ?? [];
  return front && (front === box || front.endsWith(`-${box}`)) ? box : code;
}
interface Named { item: ShopItem; keys: string[]; plain: string }
function named(items: ShopItem[]): Named[] {
  return items.flatMap((item) => {
    if (!item.code) return [];
    const plain = codeKey(plainCode(item.code));
    // "SG-W3030" also names the color, so it can only mean one cabinet.
    return [{ item, plain, keys: [...new Set([plain, codeKey(item.code), codeKey(item.code.split('-F + ')[0])])] }];
  });
}
/** Every product a code can mean, such as one cabinet in each color. */
export function findByCode(items: ShopItem[], code: string): ShopItem[] {
  const key = codeKey(code);
  return key ? named(items).filter(({ keys }) => keys.includes(key)).map(({ item }) => item) : [];
}

export interface OrderChoice { item: ShopItem; quantity: number }
/** found: ready. color: needs a cabinet color. other: not made in that color. unclear: two readings. missing: no such code. */
export interface OrderRow { text: string; status: 'found' | 'color' | 'other' | 'unclear' | 'missing'; quantity: number; item: ShopItem | null; choices: OrderChoice[] }

const sorted = (key: string) => [...key].sort().join('');
function closeness(typed: string, key: string): number {
  if (typed.length < 2) return 0;
  if (sorted(typed) === sorted(key) || typed.replace(/^([a-z]+)(\d)$/, '$10$2') === key) return 3;
  if (key.startsWith(typed) || (key.length > 2 && typed.startsWith(key)) || (typed.length > 2 && key.endsWith(typed))) return 2;
  return typed.length > 2 && typed.length === key.length && [...typed].filter((letter, at) => letter !== key[at]).length === 1 ? 1 : 0;
}

/** Finds each line in the store's own list. It never guesses: anything that is not exact is handed back as a question. */
export function matchOrder(entries: OrderEntry[], items: ShopItem[], finish: string): OrderRow[] {
  const all = named(items);
  const byKey = new Map<string, Named[]>();
  for (const one of all) for (const key of one.keys) byKey.set(key, [...(byKey.get(key) ?? []), one]);
  const isCabinet = ({ item }: Named) => item.category === 'cabinets';
  const pool = all.filter((one) => !isCabinet(one) || one.item.productId === finish);

  function read({ code, quantity }: Guess): { status: 'found' | 'color' | 'other'; item: ShopItem | null; quantity: number } | null {
    const key = codeKey(code), hits = byKey.get(key);
    if (!hits) return null;
    const own = finish ? hits.filter((one) => one.item.productId === finish) : [];
    // A code that names the color wins over the color picked for the whole list.
    if (hits.length === 1 && (!isCabinet(hits[0]) || !finish || own.length || hits[0].plain !== key)) return { status: 'found', item: hits[0].item, quantity };
    if (own.length === 1) return { status: 'found', item: own[0].item, quantity };
    return { status: finish ? 'other' : 'color', item: null, quantity };
  }
  function closest(guesses: Guess[]): OrderChoice[] {
    const best = new Map<string, OrderChoice & { score: number }>();
    for (const { code, quantity } of guesses) {
      for (const part of new Set([code, ...code.split(/\s+/)].map(codeKey))) {
        for (const { item, keys } of pool) {
          const score = Math.max(...keys.map((key) => key === part ? 4 : closeness(part, key)));
          if (score > (best.get(item.id)?.score ?? 0)) best.set(item.id, { item, quantity, score });
        }
      }
    }
    return [...best.values()].sort((left, right) => right.score - left.score).slice(0, 3).map(({ item, quantity }) => ({ item, quantity }));
  }

  return entries.map(({ text, guesses }) => {
    const known = guesses.flatMap((guess) => { const result = read(guess); return result ? [{ ...result, sure: guess.sure }] : []; });
    const [first] = known, quantity = first?.quantity ?? guesses[0]?.quantity ?? 1;
    const row = { text, quantity, item: null, choices: [] };
    if (!first) return { ...row, status: 'missing', choices: closest(guesses) };
    const found = known.filter(({ item }) => item);
    const same = new Set(found.map(({ item, quantity }) => `${item!.id} ${quantity}`)).size === 1 && found.length === known.length;
    if (same && found.some(({ sure }) => sure)) return { ...row, status: 'found', item: first.item };
    if (known.some(({ status }) => status === 'color')) return { ...row, status: 'color' };
    if (found.length) return { ...row, status: 'unclear', choices: found.map(({ item, quantity }) => ({ item: item!, quantity })) };
    return { ...row, status: 'other', choices: closest(guesses) };
  });
}
