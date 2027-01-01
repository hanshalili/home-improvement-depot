/** Digits in a row with nothing between them but spaces and signs such as "-", "/" or "(". A letter ends the number, and so does a sign that phones use for a pause. */
const NUMBER = /\+?(?:[^\p{L}\p{N},;#*+]*\d){7,}/u;
const digitsOf = (text: string) => text.replace(/\D/g, '');

/** The same rule the server uses: seven digits or more, written any way. "760-555-0100 ext 5" and "760-555-0100 cell" are both fine. */
export const validPhone = (text: string): boolean => digitsOf(text).length >= 7;

/** The number itself, and the extension after it when there is one, such as "ext 5", "x5" or ",5". */
export function readPhone(text: string): { number: string; extension: string } {
  const found = NUMBER.exec(text)?.[0] ?? text, digits = digitsOf(found);
  const [, extension = ''] = /^(?:ext\p{L}*|x|\W)*(\d{1,6})\D*$/iu.exec(text.slice(text.indexOf(found) + found.length)) ?? [];
  // No number has more than 15 digits. More than that is two of them, and the first one counts.
  return { number: `${found.startsWith('+') ? '+' : ''}${digits.length > 15 ? digits.slice(0, digits.startsWith('1') ? 11 : 10) : digits}`, extension };
}

/** Calls the number and then the extension, after a short pause. */
export function callLink(text: string): string {
  const { number, extension } = readPhone(text);
  return `tel:${number}${extension && `,${extension}`}`;
}
