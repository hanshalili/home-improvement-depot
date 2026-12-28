export type AnalyticsConsent = 'granted' | 'denied';
export const CONSENT_KEY = 'hidepot-analytics-consent-v1';
export function measurementId(value: string | undefined): string | null { return /^G-[A-Z0-9]{4,20}$/.test(value || '') ? value! : null; }
export function readAnalyticsConsent(value: string | null): AnalyticsConsent | null { return value === 'granted' || value === 'denied' ? value : null; }
export function analyticsAllowedPath(path: string): boolean {
  return path === '/' || ['/products','/collections','/about','/contact','/design-services','/privacy'].some((prefix) => path === prefix || (['/products','/collections'].includes(prefix) && /^\/[a-z0-9-]+\/[a-z0-9-]+$/.test(path) && path.startsWith(`${prefix}/`)));
}
export function analyticsPage(path: string, origin: string): { page_location:string;page_title:string;page_referrer:string } | null {
  if (!analyticsAllowedPath(path)) return null;
  return { page_location: new URL(path, origin).href, page_title: path === '/' ? 'Home' : path.split('/')[1], page_referrer: '' };
}
