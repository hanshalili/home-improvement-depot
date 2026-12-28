'use client';
import Link from 'next/link';
import { useState } from 'react';
import { SHOP_GROUPS, sizeOf } from '@/lib/shop';
import type { ShopGroup, ShopItem } from '@/lib/shop';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import { SearchIcon } from './icons';
import { PriceTag } from './price-tag';
import styles from './shop.module.css';

export function ShopList({ items }: { items: ShopItem[] }) {
  const [group, setGroup] = useState<ShopGroup | 'All'>('All');
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((item) => {
    const text = `${item.sku} ${item.lineName} ${item.name} ${item.details.join(' ')}`.toLowerCase();
    return (group === 'All' || item.group === group) && words.every((word) => text.includes(word));
  });
  return <>
    <div className={styles.controls}>
      <div className={styles.groups} role="group" aria-label="Cabinet type">{(['All', ...SHOP_GROUPS] as const).map((value) => <button key={value} type="button" aria-pressed={group === value} onClick={() => setGroup(value)}>{value}</button>)}</div>
      <label className="search-field"><SearchIcon/><span className="sr-only">Search sizes and codes</span><input type="search" value={query} maxLength={100} placeholder="Search a size or code…" onChange={(event) => setQuery(event.target.value)}/></label>
    </div>
    <p className={styles.count} role="status"><strong>{shown.length}</strong> {shown.length === 1 ? 'product' : 'products'} found</p>
    {shown.length === 0 ? <p className={styles.empty}>Nothing matches. Try a width, such as 36.</p> : <ol className={styles.list}>{shown.map((item) => <li key={item.sku}>
      <Link href={`/shop/${item.slug}`} className={styles.picture} tabIndex={-1} aria-hidden="true"><CabinetDrawing item={item}/></Link>
      <div className={styles.summary}>
        <h2><Link href={`/shop/${item.slug}`}>{item.name}</Link></h2>
        <p className={styles.sku}>{item.lineName} · SKU {item.sku}</p>
        <ul><li>{sizeOf(item)}</li>{item.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
      </div>
      <div className={styles.buy}><PriceTag price={item.price}/><AddToCart sku={item.sku} name={item.name}/></div>
    </li>)}</ol>}
  </>;
}
