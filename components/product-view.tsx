'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { asksForColor, withRequest } from '@/lib/requested-size';
import type { Measures } from '@/lib/requested-size';
import { cabinetOf, offerOf, sizeOf } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import type { Product } from '@/lib/types';
import { AddToCart } from './add-to-cart';
import { CabinetDrawing } from './cabinet-drawing';
import styles from './catalog.module.css';
import { ArrowIcon } from './icons';
import { textLink } from '@/lib/store-settings';
import { PriceTag, StockSummary } from './price-tag';
import { ProductGallery } from './product-gallery';
import type { PhotoSizes } from './product-gallery';
import { QuoteButton } from './quote-button';
import { SiteImage } from './site-image';
import { ColorPicker, SizePicker } from './size-picker';
import { useEarlyChoices } from './use-early-choices';

export interface Finish { slug: string; name: string; image: string }
interface Props { product: Pick<Product, 'id' | 'slug' | 'name' | 'description' | 'images'>; facts: Product['specifications']; items: ShopItem[] | null; stockChecked?: string | null; text?: string | null; finishes: Finish[]; finishLabel: string; photoSizes: PhotoSizes; startSize?: string; startMeasures?: Measures; startColor?: string }

/** Photo on the left, choices and facts in the middle, and one box to buy from. */
export function ProductView({ product, facts, items, stockChecked, text, finishes, finishLabel, photoSizes, startSize, startMeasures = {}, startColor }: Props) {
  const [chosenId, setChosenId] = useState(startSize);
  const choices = useRef<HTMLDivElement>(null);
  useEarlyChoices(choices);
  const several = Boolean(items && items.length > 1);
  const only = several ? undefined : items?.[0];
  const [color, setColor] = useState(startColor);
  const chosen = only ?? items?.find(({ id }) => id === chosenId);
  const item = chosen && withRequest(chosen, startMeasures, color);
  const colors = items?.[0] && asksForColor(items[0]) ? items[0].colors! : null;
  const missing = colors && !color ? 'Choose a color' : !item && 'Choose a size';
  const offer = items && offerOf(item ? [item] : items);
  const name = item?.name ?? product.name;
  const title = only ? product.name : name;
  const cabinet = cabinetOf(item?.size);
  function choose(id: string) {
    setChosenId(id);
    window.history.replaceState(null, '', `${window.location.pathname}?size=${id}`);
  }
  return <div className={styles.product}>
    <div className={styles.gallery}><ProductGallery key={only ? product.id : chosen?.id} images={product.images} sizes={photoSizes} name={title} drawing={cabinet ? <CabinetDrawing name={name} size={cabinet} labels/> : undefined}/></div>
    <div className={styles.info}>
      <h1>{title}</h1>
      {item?.code && <p className={styles.code}>Code {item.code}</p>}
      <p className={styles.lead}>{product.description}</p>
      {finishes.length > 1 && <section className={styles.choice} aria-label={finishLabel}><h2>{finishLabel}</h2><p className={styles.code}>{product.name}</p><div className={styles.finishes}>{finishes.map((finish) => <Link key={finish.slug} href={`/products/${finish.slug}`} scroll={false} aria-label={finish.name} title={finish.name} aria-current={finish.slug === product.slug ? 'page' : undefined}><SiteImage src={finish.image} alt="" fill sizes="64px"/></Link>)}</div></section>}
      {items && <div ref={choices} className={styles.sizeChoices}>{colors && <ColorPicker colors={colors} chosen={color} onChoose={setColor}/>}{several && <><SizePicker items={items} chosen={chosen} onChoose={choose}/>{items.some(({ hidden }) => hidden) && <p className={styles.sample}>Preview only: customers cannot see these sizes until the store confirms it sells them.</p>}</>}</div>}
      {(item?.size || facts.length > 0) && <section className={`${styles.choice} ${styles.details}`} aria-label="Details"><h2>Details</h2><dl>{item?.size && <><div><dt>Size</dt><dd>{sizeOf(item.size)}</dd></div>{item.details.length > 0 && <div><dt>Includes</dt><dd>{item.details.join(', ')}</dd></div>}</>}{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl></section>}
    </div>
    <aside className={styles.box} aria-label="Buy">
      {!offer ? <><p>Save it to your list and ask for a quote.</p><QuoteButton product={product}/><Link href="/quote" className="text-link">View your list <ArrowIcon/></Link></> : <>
        <StockSummary stocks={offer.stocks} wait={offer.wait}/>
        {stockChecked && offer.stocks.length > 0 && !(item ? [item] : items!).some(({ sample }) => sample) && <p className={styles.code}>Our team checked this on {stockChecked}.</p>}
        <PriceTag price={offer.price} from={offer.from}/>
        {item && !missing ? <AddToCart key={only ? product.id : chosen!.id} id={item.id} name={name}/> : <button type="button" className="button button-primary" onClick={() => { choices.current?.scrollIntoView({ block: 'center' }); choices.current?.querySelector('input')?.focus({ preventScroll: true }); }}>{missing}</button>}
        {!offer.price && <p className={styles.code}>Add it to your cart and we will include the price in your quote.</p>}
        {(item ? [item] : items!).some(({ sample }) => sample) && <p className={styles.sample}>{several ? 'This size, price' : 'This price'} and stock status are samples for testing.</p>}
      </>}
      <div className={styles.help}>{text && <a href={textLink(text, `Question about ${name}${item?.code ? ` (${item.code})` : ''}: `)} className="text-link">Text us about this <ArrowIcon/></a>}<Link href="/quote?type=general" className="text-link">Ask a question <ArrowIcon/></Link><Link href="/contact" className="text-link">See it at the showroom <ArrowIcon/></Link></div>
    </aside>
  </div>;
}
