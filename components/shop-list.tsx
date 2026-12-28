'use client';
import Link from 'next/link';
import { useState } from 'react';
import { SHOP_GROUPS, sizeOf, STOCK_LABELS } from '@/lib/shop';
import type { CabinetSize, ShopGroup, ShopItem, Stock } from '@/lib/shop';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import { SearchIcon } from './icons';
import { PriceTag, StockTag } from './price-tag';
import styles from './shop.module.css';

function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return <div className={styles.groups} role="group" aria-label={label}>{options.map(([option, text]) => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}>{text}</button>)}</div>;
}

export function ShopList({ items }: { items: (ShopItem & { size: CabinetSize })[] }) {
  const [group, setGroup] = useState<ShopGroup | 'All'>('All');
  const [stock, setStock] = useState<Stock | 'any'>('any');
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((item) => {
    const text = `${item.code} ${item.name} ${item.details.join(' ')}`.toLowerCase();
    return (group === 'All' || item.size.group === group) && (stock === 'any' || item.stock === stock) && words.every((word) => text.includes(word));
  });
  return <>
    <div className={styles.controls}>
      <Choices label="Cabinet type" options={(['All', ...SHOP_GROUPS] as const).map((name) => [name, name])} value={group} onChange={setGroup}/>
      <Choices label="Availability" options={[['any', 'Any'], ...Object.entries(STOCK_LABELS) as [Stock, string][]]} value={stock} onChange={setStock}/>
      <label className="search-field"><SearchIcon/><span className="sr-only">Search sizes and codes</span><input type="search" value={query} maxLength={100} placeholder="Search a size or code…" onChange={(event) => setQuery(event.target.value)}/></label>
    </div>
    <p className={styles.count} role="status"><strong>{shown.length}</strong> {shown.length === 1 ? 'product' : 'products'} found</p>
    {shown.length === 0 ? <p className={styles.empty}>Nothing matches. Try a width, such as 36.</p> : <ol className={styles.list}>{shown.map((item) => <li key={item.id}>
      <Link href={item.href} className={styles.picture} tabIndex={-1} aria-hidden="true"><CabinetDrawing name={item.name} size={item.size}/></Link>
      <div className={styles.summary}>
        <h2><Link href={item.href}>{item.option}</Link></h2>
        <p className={styles.sku}>{item.productName} · Code {item.code}</p>
        <ul><li>{sizeOf(item.size)}</li>{item.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
      </div>
      <div className={styles.buy}><StockTag stock={item.stock} wait={item.wait}/><PriceTag price={item.price}/><AddToCart id={item.id} name={item.name}/></div>
    </li>)}</ol>}
  </>;
}
