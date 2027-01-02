'use client';
import { useT } from './language';
import { BoxNote } from './box-note';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { itemName, sizeIn } from '@/lib/names';
import { MAX_ORDER_TEXT } from '@/lib/order-list';
import type { OrderChoice, OrderRow } from '@/lib/order-list';
import { asksForColor, colorKey, requestedId, sizeNote } from '@/lib/requested-size';
import { cabinetOf, codeLabel, formatMoney } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import { CabinetDrawing } from './cabinet-drawing';
import { ArrowIcon, CartIcon, CheckIcon } from './icons';
import styles from './order-by-code.module.css';
import { QuantityField } from './quantity-field';
import { SiteImage } from './site-image';
import { addToCart, openCart } from './use-cart';
import { whole } from './whole';

interface Line extends OrderRow { key: number; color: string }
type Finish = { id: string; name: string };
const isOut = ({ stock }: Pick<ShopItem, 'stock'>) => stock === 'out-of-stock';
const isReady = (line: Line): line is Line & { item: ShopItem } => line.status === 'found' && Boolean(line.item) && !isOut(line.item!) && line.quantity > 0 && (!asksForColor(line.item!) || Boolean(line.color));

/** The same picture the cart shows: a drawing of the cabinet, or the photo. */
function Picture({ item }: { item: ShopItem }) {
  const cabinet = cabinetOf(item.size);
  return <span className={styles.photo} data-fill={item.fills}>{cabinet ? <CabinetDrawing name="" size={cabinet}/> : <SiteImage src={item.image} alt="" fill sizes="64px"/>}</span>;
}

/** Shows what a list turns into, in the space the checked list will use. */
function Example({ rows }: { rows: OrderRow[] }) {
  const t = useT();
  return <section className={styles.example} aria-labelledby="example-title">
    <h2 id="example-title">{t('What you get back')}</h2>
    <p>{t('Each code comes back with its name and size, so you can check it before it goes in your cart.')}</p>
    <ul>{rows.map(({ text, item, quantity }) => item && <li key={text}><kbd>{text}</kbd><ArrowIcon/><Picture item={item}/><div><h3>{whole(itemName(t, item))}</h3><p>{whole(sizeIn(t, sizeNote(item)) || `${t(codeLabel(item.category))} ${item.code}`)}</p></div><strong>× {quantity}</strong></li>)}</ul>
  </section>;
}

function Question({ line, finish }: { line: Line; finish: string }) {
  const t = useT();
  const ask = line.choices.length === 0 ? '' : line.choices.length === 1 ? t('Did you mean this?') : t('Did you mean one of these?');
  if (line.status === 'color') return <>{t('Choose a cabinet color above, then check the list again.')}</>;
  if (line.status === 'other') return <>{t('We do not have this code in {finish}.', { finish })} {ask}</>;
  if (line.status === 'unclear') return <>{line.choices.length === 1 ? ask : t('This can be read in more than one way. Which one is right?')}</>;
  return <>{t('We could not find this code.')} {ask}</>;
}

/** A whole order from a list of codes. Lines that are not exact are asked about, never guessed. */
export function OrderByCode({ finishes, example }: { finishes: Finish[]; example: OrderRow[] }) {
  const t = useT();
  const [lines, setLines] = useState<Line[] | null>(null);
  const [finishName, setFinishName] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(0);
  const results = useRef<HTMLElement>(null);
  const checks = useRef(0);
  useEffect(() => { if (checks.current) { results.current?.focus({ preventScroll: true }); results.current?.scrollIntoView({ block: 'start' }); checks.current = 0; } }, [lines]);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget), finish = String(data.get('finish') ?? '');
    setPending(true); setError(''); setAdded(0);
    try {
      const response = await fetch('/api/order-list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: data.get('list'), finish }) });
      const result = await response.json() as { rows: OrderRow[]; error?: string };
      if (!response.ok) { setError(result.error ? t(result.error) : t('We could not check your list. Please try again.')); return; }
      if (!result.rows.length) { setError(t('Type at least one code, such as B36 x2.')); setLines(null); return; }
      checks.current = 1;
      setFinishName(finishes.find(({ id }) => id === finish)?.name ?? '');
      setLines(result.rows.map((row, key) => ({ ...row, key, color: '' })));
    } catch { setError(t('We could not connect. Please try again.')); }
    finally { setPending(false); }
  }
  const change = (key: number, next: Partial<Line>) => setLines((now) => now!.map((line) => line.key === key ? { ...line, ...next } : line));
  // Without a quantity the line waits until one is typed.
  const choose = (key: number, { item, quantity }: OrderChoice) => change(key, { status: 'found', item, quantity: quantity ?? 0, choices: [] });
  const ready = (lines ?? []).filter(isReady), waiting = (lines?.length ?? 0) - ready.length;
  function addAll() {
    const left = new Set<number>();
    for (const line of ready) if (!addToCart(requestedId(line.item.id, {}, line.color || undefined), line.quantity)) left.add(line.key);
    const rest = lines!.filter((line) => !isReady(line) || left.has(line.key));
    setError(!left.size ? '' : left.size === 1 ? t('Your cart is full, so 1 line could not be added. Send this quote first.') : t('Your cart is full, so {count} lines could not be added. Send this quote first.', { count: left.size }));
    setAdded(ready.length - left.size);
    setLines(rest.length ? rest : null);
    if (!rest.length) openCart();
  }

  return <div className={styles.layout}>
    <form className={styles.form} onSubmit={check} aria-label={t('Order by code')}>
      <h2 className="sr-only">{t('Type or paste your list')}</h2>
      {finishes.length > 0 && <label className="field"><span>{t('Cabinet color')}</span><select name="finish" defaultValue=""><option value="">{t('No cabinets, or choose a color')}</option>{finishes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <label className="field"><span>{t('Your list')}</span><textarea name="list" rows={8} required maxLength={MAX_ORDER_TEXT} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder={'B36 x2\nW3030 x4\nSRZ25 x20'} aria-describedby="list-help"/></label>
      <p id="list-help" className={styles.help}>{t('One product on each line, with the quantity after it. You can also paste two columns from a spreadsheet.')}</p>
      <button className="button button-primary" disabled={pending}>{pending ? t('Checking…') : t('Check my list')}<ArrowIcon/></button>
      {error && <div className="form-error" role="alert">{error}</div>}
      {added > 0 && <p className={styles.added} role="status"><CheckIcon/>{added === 1 ? t('1 line added to your cart.') : t('{count} lines added to your cart.', { count: added })} <button type="button" onClick={() => openCart()}>{t('View cart')}</button></p>}
    </form>
    {!lines && example.length > 0 && <Example rows={example}/>}
    {lines && <section ref={results} tabIndex={-1} className={styles.results} aria-label={t('Your checked list')}>
      <h2>{!ready.length ? t('Nothing ready yet') : ready.length === 1 ? t('1 line ready') : t('{count} lines ready', { count: ready.length })}</h2>
      {waiting > 0 && <p className={styles.waiting}>{waiting === 1 ? t('1 line needs your answer.') : t('{count} lines need your answer.', { count: waiting })}</p>}
      <ul>{lines.map((line) => <li key={line.key} data-ready={isReady(line)}>
        {line.status === 'found' && line.item ? <>
          <Picture item={line.item}/>
          <div>
            <h3>{whole(itemName(t, line.item))}</h3>
            <p>{whole([line.item.code && `${t(codeLabel(line.item.category))} ${line.item.code}`, sizeIn(t, sizeNote(line.item))].filter(Boolean).join(' · '))}</p>
            <p>{line.item.price ? `${formatMoney(line.item.price.priceCents)} ${t('each')}` : t('Request price')}</p>
            {isOut(line.item) ? <p className={styles.need}>{t('Out of stock')}</p> : <>
            {asksForColor(line.item) && <label className={styles.color}>{t('Color')}<select className="select" aria-label={t('Color of {name}', { name: itemName(t, line.item) })} value={line.color} onChange={(event) => change(line.key, { color: event.target.value })}><option value="">{t('Choose a color')}</option>{line.item.colors!.map((color) => <option key={color} value={colorKey(color)}>{t(color)}</option>)}</select></label>}
            {!line.quantity && <p className={styles.need}>{t('Type the quantity.')}</p>}
            <QuantityField name={itemName(t, line.item)} value={line.quantity} autoFocus={!line.quantity} onChange={(quantity) => change(line.key, { quantity })}/>
            {line.quantity > 0 && <BoxNote boxes={line.quantity} box={line.item.boxSquareFeet}/>}</>}
          </div>
        </> : <div className={styles.question}>
          <h3>{line.text}</h3>
          <p><Question line={line} finish={finishName}/></p>
          {line.choices.map((choice) => <button key={`${choice.item.id} ${choice.quantity}`} type="button" onClick={() => choose(line.key, choice)}>{choice.quantity && `${choice.quantity} × `}{itemName(t, choice.item)} <small>{choice.item.code}{isOut(choice.item) && `, ${t('Out of stock')}`}</small></button>)}
        </div>}
        <button type="button" className={styles.remove} aria-label={t('Remove {name} from this list', { name: line.item ? itemName(t, line.item) : line.text })} onClick={() => { const rest = lines.filter(({ key }) => key !== line.key); setLines(rest.length ? rest : null); }}>{t('Remove')}</button>
      </li>)}</ul>
      <div className={styles.foot}>
        {ready.length > 0 && <button type="button" className="button button-primary" onClick={addAll}><CartIcon/>{ready.length === 1 ? t('Add 1 line to cart') : t('Add {count} lines to cart', { count: ready.length })}</button>}
        {waiting > 0 && ready.length > 0 && <p>{waiting === 1 ? t('The line without an answer will stay here.') : t('The {count} lines without an answer will stay here.', { count: waiting })}</p>}
        <Link href="/send-list" className="text-link">{t('Can’t find something? Send us your list')} <ArrowIcon/></Link>
      </div>
    </section>}
  </div>;
}
