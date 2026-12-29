import es from './es';

export type Locale = 'en' | 'es';
export const LANGUAGE_COOKIE = 'hid_lang';
export type Translate = (text: string, values?: Record<string, string | number>) => string;

/** The English words are the key, so a sentence with no translation yet simply stays in English. */
export function translate(locale: Locale, text: string, values?: Record<string, string | number>): string {
  const words = (locale === 'es' && (es as Record<string, string>)[text]) || text;
  return values ? words.replace(/\{(\w+)\}/g, (whole, name: string) => name in values ? String(values[name]) : whole) : words;
}
export const translator = (locale: Locale): Translate => (text, values) => translate(locale, text, values);

// Product descriptions that differ only by a model number share one translation.
const PATTERNS: [RegExp, string, string[]][] = [
  [/^Luxury vinyl plank flooring, model (\S+)\. Waterproof and resistant to scratches, stains and dents, with a real-wood look\.$/, 'Luxury vinyl plank flooring, model {model}. Waterproof and resistant to scratches, stains and dents, with a real-wood look.', ['model']],
  [/^Cabinet hardware model (\S+)\. Confirm available finishes and dimensions with the showroom\.$/, 'Cabinet hardware model {model}. Confirm available finishes and dimensions with the showroom.', ['model']],
  [/^Cabinet hardware model (\S+)\. The source groups this model with (\S+); the shared source photos show the listed range\. Confirm the exact finish and dimensions with the showroom\.$/, 'Cabinet hardware model {model}. The source groups this model with {other}; the shared source photos show the listed range. Confirm the exact finish and dimensions with the showroom.', ['model', 'other']],
];
/** A product description in the visitor's language. Codes and measurements stay exactly as they are. */
export function describe(t: Translate, text: string): string {
  for (const [shape, key, names] of PATTERNS) {
    const found = shape.exec(text);
    if (found) return t(key, Object.fromEntries(names.map((name, index) => [name, found[index + 1]])));
  }
  return t(text);
}
