export function getSiteOrigin(): string {
  return new URL(process.env.SITE_URL || process.env.APP_ORIGIN || "http://127.0.0.1:3000").origin;
}

export const PRIVATE_PATHS = ['/admin', '/api', '/pay', '/quote', '/shop', '/account', '/cart'];
export function privatePath(path: string): boolean { return PRIVATE_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)); }
export function publicPath(path: string): string {
  const pathname = path.split(/[?#]/)[0];
  return pathname.startsWith('/') && !pathname.startsWith('//') && !/[<>\\]/.test(pathname) ? pathname : '/';
}
export function indexingEnabled(environment: Readonly<Record<string,string|undefined>> = process.env): boolean {
  if (environment.INDEX_SITE !== 'true' || environment.DOMAIN_VERIFIED !== 'true' || !environment.SITE_URL) return false;
  try { const url = new URL(environment.SITE_URL); return url.protocol === 'https:' && !/^(localhost|127\.|\[::1\])/.test(url.hostname) && !url.hostname.endsWith('.test') && !url.hostname.endsWith('.example'); } catch { return false; }
}
