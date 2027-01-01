import { describe } from './i18n';
import type { Translate } from './i18n';
import { colorOf, readRequestedId } from './requested-size';
import { kindOf, sizeOf } from './shop';
import type { ShopItem } from './shop';
import type { Product } from './types';

// Names, sizes and facts in the visitor's language. They are only for showing: orders, emails and the dashboard keep the store's own English.

/** "A001+ Luxury Vinyl Plank". A color such as "White Shaker" is a name of its own and stays as it is. */
export const productName = (t: Translate, name: string): string => describe(t, name);

/** What the product list says where the store has not given a fact yet. Customers never see it. */
export const NOT_GIVEN = 'Confirm with showroom';

/** What a browser tab and Google say. Many faucets share one plain name, so the model number tells them apart. */
export function pageTitle(t: Translate, { name, specifications }: Pick<Product, 'name' | 'specifications'>): string {
  const model = specifications.find(({ label, value }) => label === 'Model' && value !== NOT_GIVEN)?.value;
  return model && !name.includes(model) ? `${productName(t, name)}, ${model}` : productName(t, name);
}

/** `Wall Cabinet 12" x 30"`, without the color. */
export function optionName(t: Translate, option: string): string {
  const kind = kindOf({ option });
  return `${t(kind)}${option.slice(kind.length)}`;
}

/** The whole name of one item, with the color and the size a customer asked for. Spanish says the kind before the color. */
export function itemName(t: Translate, { id, productName: product, option, colors }: Pick<ShopItem, 'id' | 'productName' | 'option' | 'colors'>): string {
  const kind = kindOf({ option }), name = productName(t, product);
  const asked = readRequestedId(id), color = colorOf({ colors }, asked?.color);
  const size = asked ? sizeOf({ width: null, height: null, depth: null, ...asked.measures }) : '';
  return `${!option ? name : t(kind) === kind ? `${name} ${option}` : `${t(kind)} ${name}${option.slice(kind.length)}`}${color ? t(', {color}', { color: t(color).toLowerCase() }) : ''}${size ? t(', requested size {size}', { size: sizeIn(t, size) }) : ''}`;
}

/** `24"W x 30"H` in words. The letters only mean something in English. */
export const sizeIn = (t: Translate, text: string): string => text.replace(/(\d[\d./-]*")([WLDH])\b/g, (_, value: string, side: string) => t(`{value}${side}`, { value }));

/** One line of a list: a size, or a fact such as "Wear layer: 20 mil". */
export function factIn(t: Translate, fact: string): string {
  const [, label, value] = /^([A-Za-z ]+): (.+)$/.exec(fact) ?? [];
  return label ? `${t(label)}: ${describe(t, value)}` : sizeIn(t, fact);
}
