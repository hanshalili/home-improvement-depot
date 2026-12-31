/** Products seen lately, newest first, by the last part of their address. */
export const MOST_VIEWED = 9;
export function cleanViewed(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((slug): slug is string => typeof slug === 'string' && /^[a-z0-9-]{1,120}$/.test(slug)))].slice(0, MOST_VIEWED) : [];
}
export const withViewed = (viewed: string[], slug: string) => cleanViewed([slug, ...viewed.filter((one) => one !== slug)]);
