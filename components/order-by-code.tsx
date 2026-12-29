'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { MAX_ORDER_TEXT } from '@/lib/order-list';
import type { OrderChoice, OrderRow } from '@/lib/order-list';
import { asksForColor, colorKey, requestedId, sizeNote } from '@/lib/requested-size';
import { formatMoney } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import { ArrowIcon, CartIcon, CheckIcon } from './icons';
import styles from './order-by-code.module.css';
import { QuantityField } from './quantity-field';
import { SiteImage } from './site-image';
import { addToCart, openCart } from './use-cart';

interface Line extends OrderRow { key: number; color: string }
type Finish = { id: string; name: string };
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const isReady = (line: Line): line is Line & { item: ShopItem } => line.status === 'found' && Boolean(line.item) && (!asksForColor(line.item!) || Boolean(line.color));

function Question({ line, finish }: { line: Line; finish: string }) {
  const ask = ['', ' Did you mean this?'][line.choices.length] ?? ' Did you mean one of these?';
  if (line.status === 'color') return <>Choose a cabinet color above, then check the list again.</>;
  if (line.status === 'other') return <>We do not have this code in {finish}.{ask}</>;
  if (line.status === 'unclear') return <>{line.choices.length === 1 ? ask.trim() : 'This can be read in more than one way. Which one is right?'}</>;
  return <>We could not find this code.{ask}</>;
}

/** A whole order from a list of codes. Lines that are not exact are asked about, never guessed. */
export function OrderByCode({ finishes }: { finishes: Finish[] }) {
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
      if (!response.ok) { setError(result.error || 'We could not check your list. Please try again.'); return; }
      if (!result.rows.length) { setError('Type at least one code, such as B36 x2.'); setLines(null); return; }
      checks.current = 1;
      setFinishName(finishes.find(({ id }) => id === finish)?.name ?? '');
      setLines(result.rows.map((row, key) => ({ ...row, key, color: '' })));
    } catch { setError('We could not connect. Please try again.'); }
    finally { setPending(false); }
  }
  const change = (key: number, next: Partial<Line>) => setLines((now) => now!.map((line) => line.key === key ? { ...line, ...next } : line));
  const choose = (key: number, { item, quantity }: OrderChoice) => change(key, { status: 'found', item, quantity, choices: [] });
  const ready = (lines ?? []).filter(isReady), waiting = (lines?.length ?? 0) - ready.length;
  function addAll() {
    const left = new Set<number>();
    for (const line of ready) if (!addToCart(requestedId(line.item.id, {}, line.color || undefined), line.quantity)) left.add(line.key);
    const rest = lines!.filter((line) => !isReady(line) || left.has(line.key));
    setError(left.size ? `Your cart is full, so ${plural(left.size, 'line')} could not be added. Send this quote first.` : '');
    setAdded(ready.length - left.size);
    setLines(rest.length ? rest : null);
    if (!rest.length) openCart();
  }

  return <div className={styles.layout}>
    <form className={styles.form} onSubmit={check} aria-label="Order by code">
      <h2 className="sr-only">Type or paste your list</h2>
      {finishes.length > 0 && <label className="field"><span>Cabinet color</span><select name="finish" defaultValue=""><option value="">No cabinets, or choose a color</option>{finishes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <label className="field"><span>Your list</span><textarea name="list" rows={8} required maxLength={MAX_ORDER_TEXT} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder={'B36 x2\nW3030 x4\nSRZ25 x20'} aria-describedby="list-help"/></label>
      <p id="list-help" className={styles.help}>One product on each line, with the quantity after it. You can also paste two columns from a spreadsheet.</p>
      <button className="button button-primary" disabled={pending}>{pending ? 'Checking…' : 'Check my list'}<ArrowIcon/></button>
      {error && <div className="form-error" role="alert">{error}</div>}
      {added > 0 && <p className={styles.added} role="status"><CheckIcon/>{plural(added, 'line')} added to your cart. <button type="button" onClick={() => openCart()}>View cart</button></p>}
    </form>
    {lines && <section ref={results} tabIndex={-1} className={styles.results} aria-label="Your checked list">
      <h2>{ready.length ? `${plural(ready.length, 'line')} ready` : 'Nothing ready yet'}</h2>
      {waiting > 0 && <p className={styles.waiting}>{waiting === 1 ? '1 line needs' : `${waiting} lines need`} your answer.</p>}
      <ul>{lines.map((line) => <li key={line.key} data-ready={isReady(line)}>
        {line.status === 'found' && line.item ? <>
          <span className={styles.photo}><SiteImage src={line.item.image} alt="" fill sizes="64px"/></span>
          <div>
            <h3>{line.item.name}</h3>
            <p>{[line.item.code && `Code ${line.item.code}`, sizeNote(line.item)].filter(Boolean).join(' · ')}</p>
            <p>{line.item.price ? `${formatMoney(line.item.price.priceCents)} each` : 'Request price'}</p>
            {asksForColor(line.item) && <label className={styles.color}>Color<select aria-label={`Color of ${line.item.name}`} value={line.color} onChange={(event) => change(line.key, { color: event.target.value })}><option value="">Choose a color</option>{line.item.colors!.map((color) => <option key={color} value={colorKey(color)}>{color}</option>)}</select></label>}
            <QuantityField name={line.item.name} value={line.quantity} onChange={(quantity) => change(line.key, { quantity })}/>
          </div>
        </> : <div className={styles.question}>
          <h3>{line.text}</h3>
          <p><Question line={line} finish={finishName}/></p>
          {line.choices.map((choice) => <button key={`${choice.item.id} ${choice.quantity}`} type="button" onClick={() => choose(line.key, choice)}>{choice.quantity} × {choice.item.name} <small>{choice.item.code}</small></button>)}
        </div>}
        <button type="button" className={styles.remove} aria-label={`Remove ${line.item?.name ?? line.text} from this list`} onClick={() => { const rest = lines.filter(({ key }) => key !== line.key); setLines(rest.length ? rest : null); }}>Remove</button>
      </li>)}</ul>
      <div className={styles.foot}>
        {ready.length > 0 && <button type="button" className="button button-primary" onClick={addAll}><CartIcon/>Add {plural(ready.length, 'line')} to cart</button>}
        {waiting > 0 && ready.length > 0 && <p>The {waiting === 1 ? 'line' : `${waiting} lines`} without an answer will stay here.</p>}
        <Link href="/send-list" className="text-link">Can’t find something? Send us your list <ArrowIcon/></Link>
      </div>
    </section>}
  </div>;
}
