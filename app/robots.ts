import type { MetadataRoute } from 'next';
import { getSiteOrigin, indexingEnabled } from '@/lib/site';
export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots { const index = indexingEnabled(); return { rules: index ? { userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/pay', '/quote'] } : { userAgent: '*', disallow: '/' }, sitemap: index ? `${getSiteOrigin()}/sitemap.xml` : undefined }; }
