import { readPhone } from './phone-number';

/** When an order can be picked up or will be delivered. The store sets it, then sends the message from its own phone or email. */
export interface ReadyNotice { kind: 'pickup' | 'delivery'; day: string; from: string; to: string }

const clock = (time: string) => { const [hour, minute] = time.split(':').map(Number); return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`; };
export const readyDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
export const readyWindow = ({ from, to }: Pick<ReadyNotice, 'from' | 'to'>) => `${clock(from)} and ${clock(to)}`;

/** The words the customer receives. */
export function readyMessage(reference: string, notice: ReadyNotice): string {
  const when = `${readyDay(notice.day)}, between ${readyWindow(notice)}`;
  return notice.kind === 'pickup'
    ? `Home Improvement Depot: your order ${reference} is ready. Pick it up on ${when} at 3751 S Dogwood Rd, El Centro. Questions? Call (760) 688-4868.`
    : `Home Improvement Depot: your order ${reference} is set for delivery on ${when}. Questions? Call (760) 688-4868.`;
}
/** A number a phone can text, or nothing when it is not a full number. One with an extension is an office line, which cannot be texted. */
export function textNumber(phone: string | undefined): string | null {
  const { number, extension } = readPhone(phone ?? ''), digits = number.replace('+', '');
  return extension ? null : digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith('1') ? `+${digits}` : number.startsWith('+') && digits.length >= 8 ? `+${digits}` : null;
}
