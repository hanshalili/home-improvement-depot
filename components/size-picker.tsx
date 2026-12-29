'use client';
import { useT } from '@/components/language';
import { useState } from 'react';
import { colorKey, MEASURES } from '@/lib/requested-size';
import type { Measure } from '@/lib/requested-size';
import { formatMoney, inches, kindOf, SHOP_GROUPS } from '@/lib/shop';
import type { ShopGroup, ShopItem } from '@/lib/shop';
import styles from './catalog.module.css';
import { OTHER_COLOR, SWATCHES } from './swatches';

const LABELS: Record<Measure, string> = { width: 'Width', length: 'Length', depth: 'Depth', height: 'Height' };

/** The type and kind of cabinet first, then a button for each width, height and so on. Every press lands on a size the store lists. */
export function SizePicker({ items, chosen, onChoose }: { items: ShopItem[]; chosen?: ShopItem; onChoose: (id: string) => void }) {
  const t = useT();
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
  return <fieldset className={styles.choice}><legend>{t('Size')}</legend>
    {groups.length > 1 && <div className={styles.views} role="group" aria-label={t('Cabinet type')}>{groups.map((group) => <button key={group} type="button" aria-pressed={groupOf(near) === group} onClick={() => openGroup(group)}>{t(group)}</button>)}</div>}
    {pool !== inGroup && <fieldset className={styles.measure}><legend>{t('Kind')}</legend><div className={`${styles.chips} ${styles.kinds}`}>{kinds.map((kind) => <label key={kind}><input type="radio" name="size-kind" checked={kindOf(near) === kind} onChange={() => open(inGroup.filter((item) => kindOf(item) === kind))}/>{t(kind)}</label>)}</div></fieldset>}
    {rows.map(({ name, values }) => <fieldset key={name} className={styles.measure}><legend>{t(LABELS[name])}</legend><div className={styles.chips}>{values.map((value) => {
      const item = closest(pool.filter((option) => option.size?.[name] === value));
      const checked = (chosen ?? (items.length === 1 ? items[0] : undefined))?.size?.[name] === value;
      return <label key={value} data-other={Boolean(chosen && !checked && sameAs(item) < rows.length - 1)}><input type="radio" name={`size-${name}`} checked={checked} onChange={() => onChoose(item.id)}/>{inches(value)}</label>;
    })}</div></fieldset>)}
    {(matches.length > 1 || (!rows.length && pool.length > 0)) && <div className={styles.tiles}>{matches.map((item) => <label key={item.id}><input type="radio" name="size-item" checked={item.id === chosen?.id} onChange={() => onChoose(item.id)}/><span>{item.option}</span><span>{item.price ? formatMoney(item.price.priceCents) : t('Request price')}</span></label>)}</div>}
  </fieldset>;
}

/** For a product the store sells in several colors under one name. */
export function ColorPicker({ colors, chosen, onChoose }: { colors: string[]; chosen?: string; onChoose: (key: string) => void }) {
  const t = useT();
  return <fieldset className={styles.choice}><legend>{t('Color')}</legend><div className={styles.chips}>{colors.map((color) => <label key={color}><input type="radio" name="color" checked={colorKey(color) === chosen} onChange={() => onChoose(colorKey(color))}/><span className={styles.swatch} style={{ background: SWATCHES[color] ?? OTHER_COLOR }}/>{t(color)}</label>)}</div></fieldset>;
}
