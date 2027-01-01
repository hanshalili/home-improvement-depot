export type Locale = 'en' | 'es';
export const LANGUAGE_COOKIE = 'hid_lang';
export type Translate = (text: string, values?: Record<string, string | number>) => string;
/** The sentences of another language, by their English sentence. English needs none. */
export type Words = Record<string, string> | null;

/** The English words are the key, so a sentence with no translation yet simply stays in English. */
export const translator = (words: Words): Translate => (text, values) => {
  const shown = words?.[text] || text;
  return values ? shown.replace(/\{(\w+)\}/g, (whole, name: string) => name in values ? String(values[name]) : whole) : shown;
};
export const english = translator(null);
/** "December 31, 2026" or "31 de diciembre de 2026". */
export const dayIn = (locale: Locale, at: number, timeZone?: string): string => new Date(at).toLocaleDateString(locale === 'es' ? 'es-US' : 'en-US', { timeZone, month: 'long', day: 'numeric', year: 'numeric' });

// Product names, descriptions and waits that differ only by a model number or a measure share one translation.
const PATTERNS: [RegExp, string, string[]][] = [
  [/^Luxury vinyl plank flooring, model (\S+)\. Waterproof and resistant to scratches, stains and dents, with a real-wood look\.$/, 'Luxury vinyl plank flooring, model {model}. Waterproof and resistant to scratches, stains and dents, with a real-wood look.', ['model']],
  [/^Cabinet hardware model (\S+)\. Confirm available finishes and dimensions with the showroom\.$/, 'Cabinet hardware model {model}. Confirm available finishes and dimensions with the showroom.', ['model']],
  [/^Cabinet hardware model (\S+)\. It belongs with (\S+), and the photos show both\. Confirm the exact finish and dimensions with the showroom\.$/, 'Cabinet hardware model {model}. It belongs with {other}, and the photos show both. Confirm the exact finish and dimensions with the showroom.', ['model', 'other']],
  [/^(\S+) Luxury Vinyl Plank$/, '{code} Luxury Vinyl Plank', ['code']],
  [/^(\S+) Cabinet Handle$/, '{code} Cabinet Handle', ['code']],
  [/^(.+), (\S+") wide$/, '{name}, {value} wide', ['name', 'value']],
  [/^(\d+) to (\d+) ([a-z ]+)$/, '{from} to {to} {unit}', ['from', 'to', 'unit']],
  [/^(\d+) ([a-z ]+)$/, '{count} {unit}', ['count', 'unit']],
];
/** A product's name or description, or a wait such as "2 to 3 weeks", in the visitor's language. Codes and measurements stay exactly as they are. */
export function describe(t: Translate, text: string): string {
  const own = t(text);
  if (own !== text) return own;
  for (const [shape, key, names] of PATTERNS) {
    const found = shape.exec(text);
    if (found) return t(key, Object.fromEntries(names.map((name, index) => [name, t(found[index + 1])])));
  }
  return text;
}
