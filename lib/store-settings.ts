import { english } from './i18n';
import type { Translate } from './i18n';

/** Facts and promises only the store can give. Nothing is shown to customers until they are filled in. */
/** What customers ask before they trust a store. Each one is shown only after the store has typed it in. */
export interface StoreFacts { hours: string | null; delivery: string | null; returns: string | null; reviewUrl: string | null; instagramUrl: string | null; facebookUrl: string | null; yelpUrl: string | null; flooringUnit: string | null; countertopUnit: string | null }
export interface StoreSettings extends StoreFacts { quoteDays: number | null; holdDays: number | null; textNumber: string | null }
/** The store's own pages, given by Hans on December 29, 2026. The dashboard can replace any of them; an empty field goes back to these. */
export const STORE_LINKS = {
  reviewUrl: 'https://search.google.com/local/writereview?placeid=ChIJHxmpeodn14ARjQb1crYlAJc',
  instagramUrl: 'https://www.instagram.com/thehomeimprovementdepot/',
  facebookUrl: 'https://www.facebook.com/people/Home-Improvement-Depot/61592187539383/',
  yelpUrl: 'https://www.yelp.com/biz/home-improvement-depot-el-centro',
};
export const NO_FACTS: StoreFacts = { hours: null, delivery: null, returns: null, ...STORE_LINKS, flooringUnit: null, countertopUnit: null };
export const NO_SETTINGS: StoreSettings = { quoteDays: null, holdDays: null, textNumber: null, ...NO_FACTS };
export const factsOf = (settings: StoreSettings): StoreFacts => Object.fromEntries(Object.keys(NO_FACTS).map((key) => [key, settings[key as keyof StoreFacts]])) as unknown as StoreFacts;
/** Stand-ins nobody could take for real terms. Only the store's own people ever see them. */
export const EXAMPLE_FACTS: Record<keyof StoreFacts, string> = {
  hours: 'Mon to Fri, 0:00 to 0:00\nSat, 0:00 to 0:00\nSun, closed',
  delivery: 'We deliver to [areas]. Delivery costs $000. It usually takes 0 to 0 days.',
  returns: 'Unopened items can be returned within 00 days with the receipt. [What cannot be returned.]',
  reviewUrl: '#', instagramUrl: '#', facebookUrl: '#', yelpUrl: '#',
  flooringUnit: '[box, plank or square foot]', countertopUnit: '[slab or square foot]',
};
export const EXAMPLE_LABEL = 'Example. Needs Jimmy’s real info.';
/** Facts as a page shows them, with the names of the ones that are only examples. */
export interface ShownFacts extends StoreFacts { examples: (keyof StoreFacts)[] }
/** The websites each link may point to, so a link can never lead anywhere else. */
export const LINK_SITES: Record<'reviewUrl' | 'instagramUrl' | 'facebookUrl' | 'yelpUrl', { name: string; hosts: string[] }> = {
  reviewUrl: { name: 'Google', hosts: ['g.page', 'google.com', 'maps.app.goo.gl', 'goo.gl'] },
  instagramUrl: { name: 'Instagram', hosts: ['instagram.com'] },
  facebookUrl: { name: 'Facebook', hosts: ['facebook.com', 'fb.com'] },
  yelpUrl: { name: 'Yelp', hosts: ['yelp.com'] },
};
/** How a product is sold, such as "box" for flooring, or nothing when the store has not said. */
export const sellingUnit = (category: string, facts: Pick<StoreFacts, 'flooringUnit' | 'countertopUnit'>): string | null => category === 'flooring' ? facts.flooringUnit : category === 'countertops' ? facts.countertopUnit : null;
export const MAX_QUOTE_DAYS = 10;
export const MAX_HOLD_DAYS = 180;

/** What a customer reads before and after asking for a quote, or nothing when the store has promised nothing. */
export function promiseText({ quoteDays, holdDays }: Pick<StoreSettings, 'quoteDays' | 'holdDays'>, t: Translate = english): string {
  const held = quoteDays ? 'The prices in it are held for' : 'Prices in a quote are held for';
  return [
    quoteDays && (quoteDays === 1 ? t('We send your quote within 1 business day.') : t('We send your quote within {count} business days.', { count: quoteDays })),
    holdDays && (holdDays === 1 ? t(`${held} 1 day.`) : t(`${held} {count} days.`, { count: holdDays })),
  ].filter(Boolean).join(' ');
}

/** "Tue, Dec 29" and "Tue, Dec 29, 12:00 PM" on the store's clock, wherever the reader is. */
const storeClock = { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric' } as const;
export const storeDay = (time: number): string => new Date(time).toLocaleDateString('en-US', storeClock);
export const storeTime = (time: number): string => new Date(time).toLocaleString('en-US', { ...storeClock, hour: 'numeric', minute: '2-digit' });
/** The server's clock is hours ahead of the store's, so on New Year's Eve the two would write a different year on the same page. */
export const storeYear = (now = new Date()): string => now.toLocaleDateString('en-US', { timeZone: storeClock.timeZone, year: 'numeric' });
/** "2026-12-30" on the store's calendar. In the evening the server's own date is already the next day. */
export const storeDate = (time = Date.now()): string => new Date(pacific(time)).toISOString().slice(0, 10);
/** "2026-12-30", a day on the calendar, as "Wed, Dec 30, 2026". */
export const calendarDay = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { ...storeClock, timeZone: 'UTC', year: 'numeric' });
/** The days an appointment can be asked for, from today to a year from now. The form offers them and the server accepts the same ones. */
export function appointmentDays(time = Date.now()): { first: string; last: string } {
  const first = storeDate(time);
  return { first, last: new Date(Date.parse(`${first}T12:00:00Z`) + 365 * 86_400_000).toISOString().slice(0, 10) };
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
