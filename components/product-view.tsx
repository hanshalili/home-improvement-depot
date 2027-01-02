'use client';
import { describe } from '@/lib/i18n';
import { itemName, optionName, productName, sizeIn } from '@/lib/names';
import { useT } from '@/components/language';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { asksForColor, withRequest } from '@/lib/requested-size';
import type { Measures } from '@/lib/requested-size';
import { cabinetOf, codeLabel, formatMoney, isPlainSize, offerOf, sizeOf } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import type { Product } from '@/lib/types';
import { AddToCart } from './add-to-cart';
import { BuyBar } from './buy-bar';
import { CabinetDrawing } from './cabinet-drawing';
import styles from './catalog.module.css';
import { ArrowIcon } from './icons';
import { isPickupOnly } from '@/lib/quote';
import { PickupNote } from './pickup-note';
import { EditButton } from './owner-view';
import { textLink } from '@/lib/store-settings';
import { carryPhoto } from './photo-view';
import { PriceTag, StockSummary } from './price-tag';
import { ProductGallery } from './product-gallery';
import type { Photo } from './product-gallery';
import { QuoteButton } from './quote-button';
import { SiteImage } from './site-image';
import { ColorPicker, SizeButtons, SizePicker } from './size-picker';
import { useEarlyChoices } from './use-early-choices';
import { whole } from './whole';

export interface Finish { slug: string; name: string; image: string; fills: boolean }
export interface Series { name: string; thickness: string; slug: string }
interface Props { product: Pick<Product, 'id' | 'slug' | 'name' | 'category' | 'description' | 'images' | 'model'>; photos: Photo[]; facts: Product['specifications']; items: ShopItem[] | null; stockChecked?: string | null; text?: string | null; finishes: Finish[]; series?: Series[]; finishLabel: string; startSize?: string; startMeasures?: Measures; startColor?: string }

/** A soft ring around the choices still to make, so the eye lands there after the page moves. */
const ASK = [{ boxShadow: '0 0 0 12px transparent' }, { boxShadow: '0 0 0 12px var(--panel)', offset: .25 }, { boxShadow: '0 0 0 12px var(--panel)', offset: .6 }, { boxShadow: '0 0 0 12px transparent' }].map((frame) => ({ ...frame, borderRadius: '4px' }));

/** Photo on the left, choices and facts in the middle, and one box to buy from. */
export function ProductView({ product, facts, items, stockChecked, text, finishes, series = [], finishLabel, photos, startSize, startMeasures = {}, startColor }: Props) {
  const t = useT();
  const [chosenId, setChosenId] = useState(startSize);
  const choices = useRef<HTMLDivElement>(null), box = useRef<HTMLElement>(null);
  // Resting on another color says its name before it is opened.
  const [pointed, setPointed] = useState<string | null>(null);
  useEarlyChoices(choices);
  const several = Boolean(items && items.length > 1);
  const only = several ? undefined : items?.[0];
  const [color, setColor] = useState(startColor);
  const chosen = only ?? items?.find(({ id }) => id === chosenId);
  const item = chosen && withRequest(chosen, startMeasures, color);
  const colors = items?.[0] && asksForColor(items[0]) ? items[0].colors! : null;
  const missing = colors && !color ? t('Choose a color') : !item && t('Choose a size');
  const offer = items && offerOf(item ? [item] : items);
  const plain = productName(t, product.name), looks = finishes.map((finish) => ({ ...finish, name: productName(t, finish.name) }));
  const name = item ? itemName(t, item) : plain;
  // A size such as 26" x 110" is said beside its buttons, so the name stays the color alone.
  const plainSizes = several && items!.every(isPlainSize), Sizes = plainSizes ? SizeButtons : SizePicker;
  const title = only || plainSizes ? plain : name, code = item?.code ?? (plainSizes ? product.model : undefined);
  const out = item?.stock === 'out-of-stock';
  const cabinet = cabinetOf(item?.size);
  function choose(id: string) {
    setChosenId(id);
    window.history.replaceState(null, '', `${window.location.pathname}?size=${id}`);
  }
  return <div className={styles.product}>
    <div className={styles.gallery}><ProductGallery key={only ? product.id : chosen?.id} slug={product.slug} photos={photos} name={title} drawing={cabinet ? <CabinetDrawing name={name} size={cabinet} labels/> : undefined}/></div>
    <div className={styles.info}>
      <h1>{whole(title)}</h1>
      <EditButton id={product.id} name={product.name} size={several ? chosen?.option : undefined}/>
      {code && <p className={styles.code}>{t(codeLabel(product.category))} {code}</p>}
      {product.description && <p className={styles.lead}>{describe(t, product.description)}</p>}
      {series.length > 1 && <section className={styles.choice} aria-label={t('Series')}><h2>{t('Series')}</h2><div className={styles.series} data-stay="series">{series.map(({ name: letter, thickness, slug }) => <Link key={letter} href={`/products/${slug}`} scroll={false} onClick={() => carryPhoto()} aria-current={slug === product.slug ? 'page' : undefined}><strong>{letter}</strong><span>{t('{thickness} thick', { thickness })}</span></Link>)}</div><p className={styles.code}>{t('Every plank is 9" × 60". Each series has its own colors.')}</p></section>}
      {finishes.length > 1 && <section className={styles.choice} aria-label={t(finishLabel)}><div className={styles.named}><h2>{t(finishLabel)}</h2><p>{pointed ?? plain}</p></div><div className={styles.finishes} data-stay="colors">{looks.map((finish) => <Link key={finish.slug} href={`/products/${finish.slug}`} scroll={false} data-fill={finish.fills} onClick={() => carryPhoto()} onPointerEnter={(event) => { if (event.pointerType === 'mouse') setPointed(finish.name); }} onPointerLeave={() => setPointed(null)} onFocus={() => setPointed(finish.name)} onBlur={() => setPointed(null)} aria-label={finish.name} title={finish.name} aria-current={finish.slug === product.slug ? 'page' : undefined}><SiteImage src={finish.image} alt="" fill sizes="64px"/></Link>)}</div></section>}
      {items && <div ref={choices} className={styles.sizeChoices}>{colors && <ColorPicker colors={colors} chosen={color} onChoose={setColor}/>}{several && <><Sizes items={items} chosen={chosen} onChoose={choose}/>{items.some(({ hidden }) => hidden) && <p className={styles.sample}>{t('Preview only: customers cannot see these sizes until the store confirms it sells them.')}</p>}</>}</div>}
      {(item?.size || facts.length > 0) && <section className={`${styles.choice} ${styles.details}`} aria-label={t('Details')}><h2>{t('Details')}</h2><dl>{item?.size && <><div><dt>{t('Size')}</dt><dd>{whole(sizeIn(t, sizeOf(item.size)))}</dd></div>{item.details.length > 0 && <div><dt>{t('Includes')}</dt><dd>{item.details.map((detail) => t(detail)).join(', ')}</dd></div>}</>}{facts.map((fact) => <div key={fact.label}><dt>{t(fact.label)}</dt><dd>{describe(t, fact.value)}</dd></div>)}</dl></section>}
    </div>
    <aside ref={box} className={styles.box} aria-label={t('Buy')}>
      {!offer ? <><p>{t('Save it to your list and ask for a quote.')}</p><QuoteButton product={product}/><Link href="/quote" className="text-link">{t('View your list')} <ArrowIcon/></Link></> : <>
        <StockSummary stocks={offer.stocks} wait={offer.wait}/>
        {stockChecked && offer.stocks.length > 0 && !(item ? [item] : items!).some(({ sample }) => sample) && <p className={styles.code}>{t('Our team checked this on {day}.', { day: stockChecked })}</p>}
        <PriceTag price={offer.price} from={offer.from}/>
        {!offer.price && <p className={styles.code}>{t('Add it to your cart and we will include the price in your quote.')}</p>}
        {several && item && !missing && <p className={styles.picked}><span>{t('Size')}</span> <strong>{item.size && !plainSizes ? whole(sizeIn(t, sizeOf(item.size))) : optionName(t, item.option)}</strong></p>}
        {isPickupOnly(product.category) && <PickupNote/>}
        {item && !missing ? out ? <Link href="/quote?type=general" className="button button-primary">{several ? t('Ask about this size') : t('Ask about it')}<ArrowIcon/></Link> : <AddToCart key={only ? product.id : chosen!.id} id={item.id} name={name} box={item.boxSquareFeet}/> : <button type="button" className="button button-primary" onClick={() => { choices.current?.scrollIntoView({ block: 'center' }); choices.current?.animate(ASK, 1400); choices.current?.querySelector('input')?.focus({ preventScroll: true }); }}>{missing}</button>}
        {(item ? [item] : items!).some(({ sample }) => sample) && <p className={styles.sample}>{several ? t('This size, price and stock status are samples for testing.') : t('This price and stock status are samples for testing.')}</p>}
      </>}
      <div className={styles.help}>{text && <a href={textLink(text, `${t('Question about {name}', { name })}${item?.code ? ` (${item.code})` : ''}: `)} className="text-link">{t('Text us about this')} <ArrowIcon/></a>}<Link href="/quote?type=general" className="text-link">{t('Ask a question')} <ArrowIcon/></Link><Link href="/contact" className="text-link">{t('See it at the showroom')} <ArrowIcon/></Link></div>
    </aside>
    {offer && <BuyBar box={box} image={photos[0].src} fills={photos[0].fills} name={title} price={out ? t('Out of stock') : offer.price ? <>{offer.price.deal && <b>-{offer.price.percent}% </b>}{offer.from && `${t('From')} `}{formatMoney(offer.price.priceCents)}</> : t('Request price')} label={item && !missing ? out ? t('Ask about it') : t('Add to cart') : missing || t('Choose a size')}/>}
  </div>;
}
