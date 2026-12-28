import type { Product, Category } from './types';
import { privatePath, publicPath } from './site';
export function serializeStructuredData(data: unknown): string { return JSON.stringify(data).replace(/</g, '\\u003c'); }
export function routeStructuredData(path: string, origin: string, product?: Product, category?: Category): Record<string,unknown>[] {
  path = publicPath(path);
  if (privatePath(path)) return [];
  const business = { '@context':'https://schema.org', '@type':'HomeGoodsStore', '@id':`${origin}/#showroom`, name:'Home Improvement Depot', url:origin, logo:`${origin}/media/logo.png`, image:`${origin}/media/hero-showroom.jpg`, telephone:'+17606884868', email:'hello@thehomeimprovementdepot.com', address:{'@type':'PostalAddress',streetAddress:'3751 S Dogwood Rd',addressLocality:'El Centro',addressRegion:'CA',postalCode:'92243',addressCountry:'US'}, areaServed:'Imperial Valley' };
  const result: Record<string,unknown>[] = ['/', '/about', '/contact'].includes(path) ? [business] : [];
  const breadcrumbs = [{name:'Home',item:`${origin}/`}];
  if (product || category || path === '/products') breadcrumbs.push({name:'Collections',item:`${origin}/products`});
  if (category) breadcrumbs.push({name:category.name,item:`${origin}/collections/${category.slug}`});
  if (product) {
    if (!category) breadcrumbs.push({name:product.categoryName,item:`${origin}/collections/${product.category}`});
    breadcrumbs.push({name:product.name,item:`${origin}/products/${product.slug}`});
    result.push({'@context':'https://schema.org','@type':'Product',name:product.name,description:product.description,image:product.images.map((image)=>new URL(image,origin).href),url:`${origin}/products/${product.slug}`,category:product.categoryName});
  }
  if (breadcrumbs.length > 1) result.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:breadcrumbs.map((item,index)=>({'@type':'ListItem',position:index+1,...item}))});
  return result;
}
