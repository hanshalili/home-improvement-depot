'use client';
import Link from 'next/link';
import { useState } from 'react';
import { sizeOf } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import { AddToCart } from './add-to-cart';
import { ArrowIcon } from './icons';
import { PriceTag, StockTag } from './price-tag';
import styles from './shop.module.css';

/** Price, stock and Add to cart for one product, with a size to choose when there are several. */
export function BuyBox({ items }: { items: ShopItem[] }) {
  const [chosen, setChosen] = useState(items[0].id);
  const item = items.find(({ id }) => id === chosen) ?? items[0];
  return <div className={styles.box}>
    {items.length > 1 && <label className="field"><span>Size</span><select aria-label="Size" value={item.id} onChange={(event) => setChosen(event.target.value)}>{items.map(({ id, option }) => <option key={id} value={id}>{option}</option>)}</select></label>}
    <StockTag stock={item.stock} wait={item.wait}/>
    <PriceTag price={item.price}/>
    {item.code && <p className={styles.sku}>Code {item.code}</p>}
    {item.size && <p className={styles.sku}>{sizeOf(item.size)}</p>}
    {/* A new size starts again at a quantity of one. */}
    <AddToCart key={item.id} id={item.id} name={item.name}/>
    {!item.price && <p className={styles.small}>Add it to your cart and we will include the price in your quote.</p>}
    {item.sample && <p className={`${styles.small} ${styles.sample}`}>This size, stock and price are samples for testing.</p>}
    {item.size && <div className={styles.links}><Link href={item.href} className="text-link">Drawing and full details <ArrowIcon/></Link><Link href="/shop" className="text-link">Compare all sizes <ArrowIcon/></Link></div>}
  </div>;
}
