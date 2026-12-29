import type { MetadataRoute } from 'next';
import { getCatalog } from '@/lib/catalog';
import { shopEnabled } from '@/lib/server/shop';
import { getStoreSettings } from '@/lib/server/store-settings';
import { getSiteOrigin, indexingEnabled } from '@/lib/site';
export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap { if(!indexingEnabled())return []; const base = getSiteOrigin(); const { products, categories } = getCatalog(); return ['', '/products', ...(shopEnabled() ? ['/order', '/send-list', '/report-problem'] : []), '/about', '/design-services', '/contact', ...(shopEnabled() && (getStoreSettings().delivery || getStoreSettings().returns) ? ['/delivery-returns'] : []), '/privacy', ...categories.map((category) => `/collections/${category.slug}`), ...products.map((product) => `/products/${product.slug}`)].map((path) => ({ url: `${base}${path}`, changeFrequency: 'weekly' as const, priority: path === '' ? 1 : path.startsWith('/products/') ? 0.7 : 0.8 })); }
