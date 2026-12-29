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
