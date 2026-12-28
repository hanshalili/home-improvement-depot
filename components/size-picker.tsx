'use client';
import { useState } from 'react';
import { MAX_INCHES, measuresFor, MEASURES, validInches } from '@/lib/requested-size';
import type { Measure, Measures } from '@/lib/requested-size';
import { formatMoney, inches, SHOP_GROUPS } from '@/lib/shop';
import type { ShopItem } from '@/lib/shop';
import styles from './catalog.module.css';

const LABELS: Record<Measure, string> = { width: 'Width', length: 'Length', depth: 'Depth', height: 'Height' };

/** One button for each width, height and so on that the store lists. Every press lands on a size that exists. */
export function SizePicker({ items, chosen, onChoose }: { items: ShopItem[]; chosen?: ShopItem; onChoose: (id: string) => void }) {
  const groups = SHOP_GROUPS.filter((group) => items.some((item) => item.size?.cabinet?.group === group));
  const [group, setGroup] = useState(chosen?.size?.cabinet?.group ?? groups[0]);
  const inGroup = groups.length > 1 ? items.filter((item) => item.size?.cabinet?.group === group) : items;
  const current = chosen && inGroup.includes(chosen) ? chosen : undefined;
  const measured = MEASURES.map((name) => ({ name, values: [...new Set(inGroup.flatMap((item) => item.size?.[name] ?? []))].sort((left, right) => left - right) }))
    .filter(({ values }) => values.length > 1 || (items.length === 1 && values.length > 0));
  // When a size is missing a measurement, buttons could not reach it, so the sizes are listed by name.
  const rows = measured.every(({ name }) => inGroup.every((item) => item.size?.[name])) ? measured : [];
  // Keeps as many of the other measurements as possible when one changes.
  const closest = (name: Measure, value: number) => inGroup.filter((item) => item.size?.[name] === value)
    .map((item) => ({ item, same: rows.filter((row) => item.size?.[row.name] === current?.size?.[row.name]).length }))
    .reduce((best, next) => next.same > best.same ? next : best);
  const matches = rows.length ? inGroup.filter((item) => current && rows.every(({ name }) => item.size?.[name] === current.size?.[name])) : inGroup;
  if (!rows.length && items.length < 2) return null;
  return <fieldset className={styles.choice}><legend>Size</legend>
    {groups.length > 1 && <div className={styles.views} role="group" aria-label="Cabinet type">{groups.map((name) => <button key={name} type="button" aria-pressed={group === name} onClick={() => setGroup(name)}>{name}</button>)}</div>}
    {rows.map(({ name, values }) => <fieldset key={name} className={styles.measure}><legend>{LABELS[name]}</legend><div className={styles.chips}>{values.map((value) => {
      const { item, same } = closest(name, value);
      const checked = current ? current.size?.[name] === value : items.length === 1;
      return <label key={value} data-other={Boolean(current && !checked && same < rows.length - 1)}><input type="radio" name={`size-${name}`} checked={checked} onChange={() => onChoose(item.id)}/>{inches(value)}</label>;
    })}</div></fieldset>)}
    {matches.length > 1 && <fieldset className={styles.measure}><legend>Kind</legend><div className={styles.tiles}>{matches.map((item) => <label key={item.id}><input type="radio" name="size-kind" checked={item.id === current?.id} onChange={() => onChoose(item.id)}/><span>{item.option}</span><span>{item.price ? formatMoney(item.price.priceCents) : 'Request price'}</span></label>)}</div></fieldset>}
  </fieldset>;
}

/** For products without listed sizes. Reports null while something typed is not a usable size. */
export function SizeEntry({ category, start, onChange }: { category: string; start: Measures; onChange: (measures: Measures | null) => void }) {
  const names = measuresFor(category);
  const [text, setText] = useState<Partial<Record<Measure, string>>>(() => Object.fromEntries(Object.entries(start).map(([name, value]) => [name, String(value)])));
  const wrong = (value = '') => value !== '' && !validInches(Number(value));
  function type(name: Measure, value: string) {
    const next = { ...text, [name]: value };
    setText(next);
    onChange(names.some((key) => wrong(next[key])) ? null : Object.fromEntries(names.filter((key) => next[key]).map((key) => [key, Number(next[key])])));
  }
  const problem = names.some((name) => wrong(text[name]));
  return <fieldset className={styles.choice}><legend>Size</legend>
    <p className={styles.code}>Enter the size you need, in inches. Not sure? Leave it blank and we will help you choose.</p>
    <div className={styles.entry}>{names.map((name) => <label key={name}>{LABELS[name]}<span><input inputMode="decimal" autoComplete="off" maxLength={8} value={text[name] ?? ''} aria-invalid={wrong(text[name])} aria-describedby={problem ? 'size-problem' : undefined} onChange={(event) => type(name, event.target.value.trim())}/></span></label>)}</div>
    <p id="size-problem" className={styles.sample} role="status">{problem && `Use a number up to ${MAX_INCHES}, in eighths of an inch, such as 34.5.`}</p>
  </fieldset>;
}
