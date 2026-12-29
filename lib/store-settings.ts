import { translate } from './i18n';
import type { Translate } from './i18n';

/** Facts and promises only the store can give. Nothing is shown to customers until they are filled in. */
export interface StoreSettings { quoteDays: number | null; holdDays: number | null; textNumber: string | null }
export const NO_SETTINGS: StoreSettings = { quoteDays: null, holdDays: null, textNumber: null };
export const MAX_QUOTE_DAYS = 10;
export const MAX_HOLD_DAYS = 180;

/** What a customer reads before and after asking for a quote, or nothing when the store has promised nothing. */
export function promiseText({ quoteDays, holdDays }: Pick<StoreSettings, 'quoteDays' | 'holdDays'>, t: Translate = (text, values) => translate('en', text, values)): string {
  const held = quoteDays ? 'The prices in it are held for' : 'Prices in a quote are held for';
  return [
    quoteDays && (quoteDays === 1 ? t('We send your quote within 1 business day.') : t('We send your quote within {count} business days.', { count: quoteDays })),
    holdDays && (holdDays === 1 ? t(`${held} 1 day.`) : t(`${held} {count} days.`, { count: holdDays })),
  ].filter(Boolean).join(' ');
}

const pacific = (time: number) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(time).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
};
/** The end of the promised business day, Monday to Friday, on the store's clock. */
export function quoteDueAt(sentAt: number, quoteDays: number): number {
  const day = new Date(pacific(sentAt));
  for (let left = quoteDays; left > 0;) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() % 6) left--;
  }
  const end = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 23, 59, 59);
  // The clock may change between the two days, so the difference is read at the end itself.
  const guess = end + 8 * 3_600_000;
  return guess - (pacific(guess) - end);
}

/** A link that opens the customer's own messages with the first words filled in. */
export const textLink = (number: string, words: string) => `sms:${number}?&body=${encodeURIComponent(words)}`;
/** +17605550100 as (760) 555-0100. */
export const shownNumber = (number: string) => number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
