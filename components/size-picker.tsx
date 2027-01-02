'use client';
import { useT } from '@/components/language';
import { useState } from 'react';
import { optionName } from '@/lib/names';
import { colorKey, MEASURES } from '@/lib/requested-size';
import type { Measure } from '@/lib/requested-size';
import { formatMoney, inches, kindOf, SHOP_GROUPS } from '@/lib/shop';
import type { ShopGroup, ShopItem } from '@/lib/shop';
import { nearestSize, pressSize } from '@/lib/size-choice';
import styles from './catalog.module.css';
import { OTHER_COLOR, SWATCHES } from './swatches';

const LABELS: Record<Measure, string> = { width: 'Width', length: 'Length', depth: 'Depth', height: 'Height' };

const SAID: Record<Measure, string> = { width: '{value} wide', length: '{value} long', depth: '{value} deep', height: '{value} high' };

/** The type and kind of cabinet first, then a button for each width, height and so on. Every press lands on a size the store lists, and a note says so when that is not the size the customer asked for. */
export function SizePicker({ items, chosen, onChoose }: { items: ShopItem[]; chosen?: ShopItem; onChoose: (id: string) => void }) {
  const t = useT();
  const [opened, setOpened] = useState(items[0]);
  const [note, setNote] = useState<{ under: Measure | ''; text: string }>({ under: '', text: '' });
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
  const names = rows.map(({ name }) => name);
  const say = (name: Measure, ...values: number[]) => {
    const written = values.map(inches), last = written.pop()!;
    return t(SAID[name], { value: written.length ? t('{list} or {last}', { list: written.join(', '), last }) : last });
  };
  const closest = (name: Measure, item: ShopItem) => t('We changed it to {size}, the closest size we list.', { size: say(name, item.size![name]!) });
  function press(name: Measure, value: number) {
    const { item, only, changed } = pressSize(pool, near, names, name, value);
    const lead = names[0], width = near.size![lead]!;
    const another = t(lead === 'width' ? 'another width' : lead === 'length' ? 'another length' : 'another size');
    if (only && chosen) { setNote({ under: name, text: `${t('{size} only comes {others}.', { size: say(lead, width), others: say(name, ...only) })} ${t('For {size}, choose {another} above.', { size: say(name, value), another })}` }); return; }
    const first = only ? nearestSize(pool.filter((option) => option.size?.[name] === value), near, lead) : item;
    const text = !chosen ? (name === lead ? '' : t('This is {size}. Choose {another} above if you need it.', { size: say(lead, first.size![lead]!), another }))
      : changed.length ? t('We changed it to {size}, the closest size we list.', { size: changed.map((row) => say(row, item.size![row]!)).join(', ') }) : '';
    setNote({ under: name, text });
    onChoose(first.id);
  }
  function open(options: ShopItem[]) {
    const item = nearestSize(options, near);
    const moved = chosen?.size?.width && item.size?.width && item.size.width !== chosen.size.width;
    setNote({ under: '', text: moved ? closest('width', item) : '' });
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
    <p className={styles.sizeNote} role="status">{!note.under && note.text}</p>
    {rows.map(({ name, values }) => <fieldset key={name} className={styles.measure}><legend>{t(LABELS[name])}</legend><div className={styles.chips}>{values.map((value) => {
      const { only, changed } = pressSize(pool, near, names, name, value);
      const checked = (chosen ?? (items.length === 1 ? items[0] : undefined))?.size?.[name] === value;
      const out = pool.filter((item) => item.size?.[name] === value).every(({ stock }) => stock === 'out-of-stock');
      return <label key={value} data-out={out} data-other={Boolean(chosen && !checked && (only || changed.length))}><input type="radio" name={`size-${name}`} checked={checked} onChange={() => press(name, value)}/>{inches(value)}{out && <span className="sr-only"> {t('Out of stock')}</span>}</label>;
    })}</div><p className={styles.sizeNote} role="status">{note.under === name && note.text}</p></fieldset>)}
    {(matches.length > 1 || (!rows.length && pool.length > 0)) && <div className={styles.tiles}>{matches.map((item) => <label key={item.id} data-out={item.stock === 'out-of-stock'}><input type="radio" name="size-item" checked={item.id === chosen?.id} onChange={() => onChoose(item.id)}/><span>{optionName(t, item.option)}</span><span>{item.stock === 'out-of-stock' ? t('Out of stock') : item.price ? formatMoney(item.price.priceCents) : t('Request price')}</span></label>)}</div>}
  </fieldset>;
}

/** Sizes without names of their own, such as a countertop's: one button for each whole size, with its price. A size that is out of stock is grayed out, and can still be read. */
export function SizeButtons({ items, chosen, onChoose }: { items: ShopItem[]; chosen?: ShopItem; onChoose: (id: string) => void }) {
  const t = useT();
  return <fieldset className={styles.choice}><legend>{t('Size')}{chosen && <> <span className={styles.chosenSize}>{chosen.option}</span></>}</legend>
    <div className={styles.sizeButtons}>{items.map((item) => <label key={item.id} data-out={item.stock === 'out-of-stock'}>
      <input type="radio" name="size-item" checked={item.id === chosen?.id} onChange={() => onChoose(item.id)}/>
      <span>{item.option}</span> <span>{item.stock === 'out-of-stock' ? t('Out of stock') : item.price ? formatMoney(item.price.priceCents) : t('Request price')}</span>
    </label>)}</div>
  </fieldset>;
}

/** For a product the store sells in several colors under one name. */
export function ColorPicker({ colors, chosen, onChoose }: { colors: string[]; chosen?: string; onChoose: (key: string) => void }) {
  const t = useT();
  return <fieldset className={styles.choice}><legend>{t('Color')}</legend><div className={styles.chips}>{colors.map((color) => <label key={color}><input type="radio" name="color" checked={colorKey(color) === chosen} onChange={() => onChoose(colorKey(color))}/><span className={styles.swatch} style={{ background: SWATCHES[color] ?? OTHER_COLOR }}/>{t(color)}</label>)}</div></fieldset>;
}
