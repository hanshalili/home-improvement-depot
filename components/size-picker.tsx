'use client';
import { useState } from 'react';
import { colorKey, MAX_INCHES, measuresFor, MEASURES, validInches } from '@/lib/requested-size';
import type { Measure, Measures } from '@/lib/requested-size';
import { formatMoney, inches, kindOf, SHOP_GROUPS } from '@/lib/shop';
import type { ShopGroup, ShopItem } from '@/lib/shop';
import styles from './catalog.module.css';
import { SWATCHES } from './swatches';

const LABELS: Record<Measure, string> = { width: 'Width', length: 'Length', depth: 'Depth', height: 'Height' };

/** The type and kind of cabinet first, then a button for each width, height and so on. Every press lands on a size the store lists. */
export function SizePicker({ items, chosen, onChoose }: { items: ShopItem[]; chosen?: ShopItem; onChoose: (id: string) => void }) {
  const [opened, setOpened] = useState(items[0]);
  const near = chosen ?? opened;
  const groupOf = (item: ShopItem) => item.size?.cabinet?.group;
  const groups = SHOP_GROUPS.filter((group) => items.some((item) => groupOf(item) === group));
  const inGroup = groups.length > 1 ? items.filter((item) => groupOf(item) === groupOf(near)) : items;
  const kinds = [...new Set(inGroup.map(kindOf))];
  const pool = kinds.length > 1 && kinds.length < inGroup.length ? inGroup.filter((item) => kindOf(item) === kindOf(near)) : inGroup;
  const measured = MEASURES.map((name) => ({ name, values: [...new Set(pool.flatMap((item) => item.size?.[name] ?? []))].sort((left, right) => left - right) }))
    .filter(({ values }) => values.length > 1 || (pool.length === 1 && values.length > 0));
  // When a size is missing a measurement, buttons could not reach it, so the sizes are listed by name.
  const rows = measured.every(({ name }) => pool.every((item) => item.size?.[name])) ? measured : [];
  const sameAs = (item: ShopItem) => rows.filter(({ name }) => item.size?.[name] === near.size?.[name]).length;
  // Keeps the kind and as many measurements as possible when one thing changes.
  const closest = (options: ShopItem[]) => options.reduce((best, item) => {
    const score = (one: ShopItem) => MEASURES.filter((name) => one.size?.[name] === near.size?.[name]).length + (kindOf(one) === kindOf(near) ? 10 : 0);
    return score(item) > score(best) ? item : best;
  });
  function open(options: ShopItem[]) {
    const item = closest(options);
    if (chosen) onChoose(item.id); else setOpened(item);
  }
  // A new type starts at its first kind, which the store lists as the usual one.
  function openGroup(group: ShopGroup) {
    const options = items.filter((item) => groupOf(item) === group);
    open(options.filter((item) => kindOf(item) === kindOf(options[0])));
  }
  const matches = rows.length ? pool.filter((item) => chosen && rows.every(({ name }) => item.size?.[name] === chosen.size?.[name])) : pool;
  if (!rows.length && items.length < 2) return null;
  return <fieldset className={styles.choice}><legend>Size</legend>
    {groups.length > 1 && <div className={styles.views} role="group" aria-label="Cabinet type">{groups.map((group) => <button key={group} type="button" aria-pressed={groupOf(near) === group} onClick={() => openGroup(group)}>{group}</button>)}</div>}
    {pool !== inGroup && <fieldset className={styles.measure}><legend>Kind</legend><div className={`${styles.chips} ${styles.kinds}`}>{kinds.map((kind) => <label key={kind}><input type="radio" name="size-kind" checked={kindOf(near) === kind} onChange={() => open(inGroup.filter((item) => kindOf(item) === kind))}/>{kind}</label>)}</div></fieldset>}
    {rows.map(({ name, values }) => <fieldset key={name} className={styles.measure}><legend>{LABELS[name]}</legend><div className={styles.chips}>{values.map((value) => {
      const item = closest(pool.filter((option) => option.size?.[name] === value));
      const checked = (chosen ?? (items.length === 1 ? items[0] : undefined))?.size?.[name] === value;
      return <label key={value} data-other={Boolean(chosen && !checked && sameAs(item) < rows.length - 1)}><input type="radio" name={`size-${name}`} checked={checked} onChange={() => onChoose(item.id)}/>{inches(value)}</label>;
    })}</div></fieldset>)}
    {(matches.length > 1 || (!rows.length && pool.length > 0)) && <div className={styles.tiles}>{matches.map((item) => <label key={item.id}><input type="radio" name="size-item" checked={item.id === chosen?.id} onChange={() => onChoose(item.id)}/><span>{item.option}</span><span>{item.price ? formatMoney(item.price.priceCents) : 'Request price'}</span></label>)}</div>}
  </fieldset>;
}

/** For products without listed sizes. Reports null while something typed is not a usable size. `unsure` is given when the customer has to answer. */
export function SizeEntry({ category, start, onChange, unsure, onUnsure }: { category: string; start: Measures; onChange: (measures: Measures | null) => void; unsure?: boolean; onUnsure: (unsure: boolean) => void }) {
  const names = measuresFor(category);
  const [text, setText] = useState<Partial<Record<Measure, string>>>(() => Object.fromEntries(Object.entries(start).map(([name, value]) => [name, String(value)])));
  const wrong = (value = '') => value !== '' && !validInches(Number(value));
  function type(name: Measure, value: string) {
    const next = { ...text, [name]: value };
    setText(next);
    onUnsure(false);
    onChange(names.some((key) => wrong(next[key])) ? null : Object.fromEntries(names.filter((key) => next[key]).map((key) => [key, Number(next[key])])));
  }
  const problem = names.some((name) => wrong(text[name]));
  return <fieldset className={styles.choice}><legend>Size</legend>
    <p className={styles.code}>Enter the size you need, in inches.{unsure === undefined && ' Not sure? Leave it blank and we will help you choose.'}</p>
    <div className={styles.entry}>{names.map((name) => <label key={name}>{LABELS[name]}<span><input inputMode="decimal" autoComplete="off" maxLength={8} value={text[name] ?? ''} aria-invalid={wrong(text[name])} aria-describedby={problem ? 'size-problem' : undefined} onChange={(event) => type(name, event.target.value.trim())}/></span></label>)}</div>
    {unsure !== undefined && <div className={styles.chips}><label><input type="checkbox" checked={unsure} onChange={(event) => { setText({}); onChange({}); onUnsure(event.target.checked); }}/>Not sure, help me choose</label></div>}
    <p id="size-problem" className={styles.sample} role="status">{problem && `Use a number up to ${MAX_INCHES}, in eighths of an inch, such as 34.5.`}</p>
  </fieldset>;
}

/** For a product the store sells in several colors under one name. */
export function ColorPicker({ colors, chosen, onChoose }: { colors: string[]; chosen?: string; onChoose: (key: string) => void }) {
  return <fieldset className={styles.choice}><legend>Color</legend><div className={styles.chips}>{colors.map((color) => <label key={color}><input type="radio" name="color" checked={colorKey(color) === chosen} onChange={() => onChoose(colorKey(color))}/><span className={styles.swatch} style={{ background: SWATCHES[color] }}/>{color}</label>)}</div></fieldset>;
}
