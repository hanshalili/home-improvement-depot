'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { cabinetOf, formatMoney, offerOf, SHOP_GROUPS, sizeOf } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import type { Product } from '@/lib/types';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import styles from './catalog.module.css';
import { ArrowIcon } from './icons';
import { PriceTag, StockSummary } from './price-tag';
import { ProductGallery } from './product-gallery';
import { QuoteButton } from './quote-button';
import { SiteImage } from './site-image';

export interface Finish { slug: string; name: string; image: string }
interface Props { product: Pick<Product, 'id' | 'slug' | 'name' | 'description' | 'images'>; facts: Product['specifications']; items: ShopItem[] | null; finishes: Finish[]; finishLabel: string; startSize?: string }

function SizeChoices({ items, chosen, onChoose }: { items: ShopItem[]; chosen?: ShopItem; onChoose: (id: string) => void }) {
  const [picked, setPicked] = useState(chosen?.size?.cabinet?.group ?? items[0].size?.cabinet?.group);
  const groups = SHOP_GROUPS.filter((group) => items.some((item) => item.size?.cabinet?.group === group));
  const shown = groups.length > 1 ? items.filter((item) => item.size?.cabinet?.group === picked) : items;
  return <fieldset className={styles.choice}><legend>Size</legend>
    {groups.length > 1 && <div className={styles.views} role="group" aria-label="Cabinet type">{groups.map((group) => <button key={group} type="button" aria-pressed={picked === group} onClick={() => setPicked(group)}>{group}</button>)}</div>}
    <div className={styles.tiles}>{shown.map((item) => <label key={item.id}><input type="radio" name="size" value={item.id} checked={item.id === chosen?.id} onChange={() => onChoose(item.id)}/><span>{item.option}</span><span>{item.price ? formatMoney(item.price.priceCents) : 'Request price'}</span></label>)}</div>
  </fieldset>;
}

/** Photo on the left, choices and facts in the middle, and one box to buy from. */
export function ProductView({ product, facts, items, finishes, finishLabel, startSize }: Props) {
  const [chosenId, setChosenId] = useState(startSize);
  const choices = useRef<HTMLDivElement>(null);
  const several = Boolean(items && items.length > 1);
  const item = several ? items!.find(({ id }) => id === chosenId) : items?.[0];
  const offer = items && offerOf(item ? [item] : items);
  const name = item?.name ?? product.name;
  const cabinet = cabinetOf(item?.size);
  function choose(id: string) {
    setChosenId(id);
    window.history.replaceState(null, '', `${window.location.pathname}?size=${id}`);
  }
  return <div className={styles.product}>
    <div className={styles.gallery}><ProductGallery key={item?.id} images={product.images} name={name} drawing={cabinet ? <CabinetDrawing name={name} size={cabinet} labels/> : undefined}/></div>
    <div className={styles.info}>
      <h1>{name}</h1>
      {item?.code && <p className={styles.code}>Code {item.code}</p>}
      <p className={styles.lead}>{product.description}</p>
      {finishes.length > 1 && <section className={styles.choice} aria-label={finishLabel}><h2>{finishLabel}</h2><p className={styles.code}>{product.name}</p><div className={styles.finishes}>{finishes.map((finish) => <Link key={finish.slug} href={`/products/${finish.slug}`} scroll={false} aria-label={finish.name} title={finish.name} aria-current={finish.slug === product.slug ? 'page' : undefined}><SiteImage src={finish.image} alt="" fill sizes="64px"/></Link>)}</div></section>}
      {several && <div ref={choices} className={styles.sizeChoices}><SizeChoices items={items!} chosen={item} onChoose={choose}/></div>}
      {(item?.size || facts.length > 0) && <section className={`${styles.choice} ${styles.details}`} aria-label="Details"><h2>Details</h2><dl>{item?.size && <><div><dt>Size</dt><dd>{sizeOf(item.size)}</dd></div>{item.details.length > 0 && <div><dt>Includes</dt><dd>{item.details.join(', ')}</dd></div>}</>}{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl></section>}
    </div>
    <aside className={styles.box} aria-label="Buy">
      {!offer ? <><p>Save it to your list and ask for a quote.</p><QuoteButton product={product}/><Link href="/quote" className="text-link">View your list <ArrowIcon/></Link></> : <>
        <StockSummary stocks={offer.stocks} wait={offer.wait}/>
        <PriceTag price={offer.price} from={offer.from}/>
        {item ? <AddToCart key={item.id} id={item.id} name={name}/> : <button type="button" className="button button-primary" onClick={() => { choices.current?.scrollIntoView({ block: 'center' }); choices.current?.querySelector('input')?.focus({ preventScroll: true }); }}>Choose a size</button>}
        {!offer.price && <p className={styles.code}>Add it to your cart and we will include the price in your quote.</p>}
        {items!.some(({ sample }) => sample) && <p className={styles.sample}>This price and stock status are samples for testing.</p>}
      </>}
      <div className={styles.help}><Link href="/quote?type=general" className="text-link">Ask a question <ArrowIcon/></Link><Link href="/contact" className="text-link">See it at the showroom <ArrowIcon/></Link></div>
    </aside>
  </div>;
}
