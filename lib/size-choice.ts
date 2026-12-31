import { MEASURES } from './requested-size';
import type { Measure } from './requested-size';
import { kindOf } from './shop';
import type { ShopItem } from './shop';

const measureOf = (item: ShopItem, name: Measure): number => item.size?.[name] ?? 0;
const valuesOf = (items: ShopItem[], name: Measure): number[] => [...new Set(items.map((item) => measureOf(item, name)))].sort((left, right) => left - right);

/** The nearest size to the one on screen: the same kind first, then the same width, then as many equal measurements as possible, then the smallest step. */
export function nearestSize(options: ShopItem[], near: ShopItem, lead: Measure = 'width'): ShopItem {
  const far = (item: ShopItem): number[] => [
    Number(kindOf(item) !== kindOf(near)),
    Math.abs(measureOf(item, lead) - measureOf(near, lead)),
    MEASURES.filter((name) => measureOf(item, name) !== measureOf(near, name)).length,
    MEASURES.reduce((sum, name) => sum + Math.abs(measureOf(item, name) - measureOf(near, name)), 0),
  ];
  return options.reduce((best, item) => {
    const left = far(item), right = far(best), at = left.findIndex((value, index) => value !== right[index]);
    return at >= 0 && left[at] < right[at] ? item : best;
  });
}

export interface SizeStep {
  item: ShopItem;
  /** Set when the width on screen is not made with the pressed value: the values it is made with. Nothing changes then. */
  only?: number[];
  /** The other measurements that had to change with it. */
  changed: Measure[];
}

/** What one press on a measurement does. The first row, usually the width, never changes unless the customer presses it. */
export function pressSize(pool: ShopItem[], near: ShopItem, rows: Measure[], name: Measure, value: number): SizeStep {
  const lead = rows[0];
  const options = pool.filter((item) => measureOf(item, name) === value);
  if (name !== lead) {
    const same = pool.filter((item) => measureOf(item, lead) === measureOf(near, lead));
    const kept = options.filter((item) => same.includes(item));
    if (!kept.length) return { item: near, only: valuesOf(same, name), changed: [] };
    options.splice(0, options.length, ...kept);
  }
  // Pressing the first row keeps the other rows, so the distance is counted from the pressed value.
  const from = name === lead ? { ...near, size: { ...near.size!, [name]: value } } : near;
  const item = nearestSize(options, from, lead);
  return { item, changed: rows.filter((row) => row !== name && measureOf(item, row) !== measureOf(near, row)) };
}
