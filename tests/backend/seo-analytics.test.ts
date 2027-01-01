import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { analyticsAllowedPath, analyticsPage, measurementId, readAnalyticsConsent } from '../../lib/analytics';
import { indexingEnabled, privatePath, publicPath } from '../../lib/site';
import { routeStructuredData, serializeStructuredData } from '../../lib/seo';
import { english } from '../../lib/i18n';
import { pageTitle } from '../../lib/names';
import type { Catalog } from '../../lib/types';

test('indexing stays disabled until a verified public HTTPS domain is explicitly enabled',()=>{
  const config={SITE_URL:'https://showroom.example.org',INDEX_SITE:'true',DOMAIN_VERIFIED:'true'};
  assert.equal(indexingEnabled({}),false);
  assert.equal(indexingEnabled({...config,DOMAIN_VERIFIED:'false'}),false);
  assert.equal(indexingEnabled({...config,INDEX_SITE:'false'}),false);
  for(const SITE_URL of ['http://showroom.example.org','http://127.0.0.1:3000','https://localhost','https://sample.test','https://sample.example'])assert.equal(indexingEnabled({...config,SITE_URL}),false);
  assert.equal(indexingEnabled(config),true);
});
test('private inquiry, owner, API and payment paths are excluded from public metadata',()=>{
  for(const path of ['/quote','/quote/anything','/admin','/api/inquiries','/pay/sensitive-capability']){
    assert.equal(privatePath(path),true);
    assert.deepEqual(routeStructuredData(path,'https://showroom.example.org'),[]);
    assert.equal(analyticsAllowedPath(path),false);
  }
});
test('canonical paths omit query strings, fragments and invalid external paths',()=>{
  assert.equal(publicPath('/products/cabinets-gray-shaker?email=private#name'),'/products/cabinets-gray-shaker');
  assert.equal(publicPath('//unrelated.example'),'/');
  assert.equal(publicPath('https://unrelated.example'),'/');
});
test('business JSON-LD only states verified business facts',()=>{
  const [business]=routeStructuredData('/','https://showroom.example.org');
  assert.equal(business['@type'],'HomeGoodsStore');
  assert.equal(business.telephone,'+17606884868');
  assert.equal((business.address as Record<string,string>).streetAddress,'3751 S Dogwood Rd');
  for(const invented of ['openingHours','aggregateRating','review','priceRange'])assert.equal(invented in business,false);
});
test('real product JSON-LD and breadcrumbs use the configured domain without invented offers',()=>{
  const catalog=JSON.parse(readFileSync('data/catalog.json','utf8')) as Catalog;
  const product=catalog.products[0];
  const schema=routeStructuredData(`/products/${product.slug}`,'https://showroom.example.org',product);
  const description=schema.find(item=>item['@type']==='Product')!;
  assert.equal(description.name,product.name);
  assert.equal(description.url,`https://showroom.example.org/products/${product.slug}`);
  assert.equal('offers' in description,false);assert.equal('aggregateRating' in description,false);
  const breadcrumbs=schema.find(item=>item['@type']==='BreadcrumbList')!;
  assert.equal((breadcrumbs.itemListElement as unknown[]).length,4);
});
test('a product page is titled with its model number, and with its name alone while the store has none',()=>{
  const {products}=JSON.parse(readFileSync('data/catalog.json','utf8')) as Catalog;
  const titles=new Map(products.map((product)=>[product.slug,pageTitle(english,product)]));
  assert.equal(titles.get('fixtures-ft-n88421-s-bn'),'Nickel faucet, FT-N88421-S-BN');
  assert.equal(titles.get('fixtures-oval-vessel-basin'),'Oval Vessel Basin');
  assert.equal(titles.get('hardware-srz12-cabinet-handle'),'SRZ12 Cabinet Handle');
  assert.equal(new Set(titles.values()).size,products.length,'no two pages share a title');
});
test('JSON-LD serialization cannot terminate its script element',()=>{
  const value=serializeStructuredData({name:'</script><script>alert(1)</script>'});
  assert.equal(value.includes('<'),false);assert.equal(JSON.parse(value).name,'</script><script>alert(1)</script>');
});
test('analytics defaults to no consent and accepts only a strict GA4 identifier',()=>{
  assert.equal(readAnalyticsConsent(null),null);assert.equal(readAnalyticsConsent('yes'),null);
  assert.equal(readAnalyticsConsent('granted'),'granted');assert.equal(readAnalyticsConsent('denied'),'denied');
  for(const value of [undefined,'','G-ABC&email=secret','UA-123456','https://tracker.example','G-ABC<script>'])assert.equal(measurementId(value),null);
  assert.equal(measurementId('G-ABCD123456'),'G-ABCD123456');
});
test('analytics payload allowlist excludes private pages and all URL parameters',()=>{
  for(const path of ['/quote','/pay/token','/admin','/api/health','/contact?email=private','/products?search=private','/products/name#private','/unknown'])assert.equal(analyticsPage(path,'https://showroom.example.org'),null);
  assert.deepEqual(analyticsPage('/products/cabinets-gray-shaker','https://showroom.example.org'),{page_location:'https://showroom.example.org/products/cabinets-gray-shaker',page_title:'products',page_referrer:''});
});
