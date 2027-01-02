import { fillsFrame } from "../photos";
import { priceFor } from "../shop";
import type { ShopItem } from "../shop";
import { asksForColor, colorOf, measuresFor, readRequestedId, takesRequestedSize, withRequest } from "../requested-size";
import { botCheckConfigured } from "./bot-check";
import { readPublishedProducts } from "./catalog";
import { ApiError } from "./errors";
import { codeId, getPriceRows, showsHiddenSizes } from "./price-list";
import type { PriceRow } from "./price-list";
import { runtimeConfiguration } from "./runtime-config";

type Environment = Readonly<Record<string, string | undefined>>;
/**
 * "preview" is the full test shop with samples and accounts, and refuses to run on any address outside this computer.
 * "quotes" is what customers get: the cart sends a quote request, samples are never shown, and accounts are off.
 */
export function shopMode(environment: Environment = process.env): "preview" | "quotes" | null {
  if (environment.SHOP_PREVIEW === "true" && runtimeConfiguration(environment).loopback) return "preview";
  return environment.SHOP_MODE === "quotes" ? "quotes" : null;
}
export function shopEnabled(environment?: Environment): boolean { return shopMode(environment) !== null; }
/** On the public site accounts need the switch, emails that reach customers, and the bot check. Without all three nobody could confirm an email. */
export function accountsEnabled(environment: Environment = process.env): boolean {
  const mode = shopMode(environment);
  return mode === "preview" || (mode === "quotes" && environment.CUSTOMER_ACCOUNTS === "true" && environment.CUSTOMER_EMAILS === "true" && botCheckConfigured(environment));
}

const notAvailable = () => new ApiError(404, "This page is not available.");
export function requireShop(): void { if (!shopEnabled()) throw notAvailable(); }
export function requireAccounts(): void { if (!accountsEnabled()) throw notAvailable(); }

/** A size marked as a sample is left out for customers. A whole product stays, without its sample price and stock. */
function sellableRows(): PriceRow[] {
  const rows = getPriceRows();
  if (shopMode() === "preview") return rows;
  return rows.filter(({ sample, option }) => !sample || !option).map((row) => row.sample ? { ...row, listCents: null, dealPercent: 0, stock: null, wait: "", sample: false } : row);
}

/** Every published product can be bought. One that is missing from the price list simply has no price yet. */
export function getShopItems(discountPercent = 0): ShopItem[] {
  if (!shopEnabled()) return [];
  const priceRows = sellableRows();
  // The public shop never shows a hidden size, whatever the dashboard switch says.
  const showHidden = shopMode() === "preview" && showsHiddenSizes();
  const rowsByProduct = Map.groupBy(priceRows.filter(({ hidden }) => showHidden || !hidden), (row) => row.productId);
  // Vendors use one code for the same cabinet in every color, so a shared code also needs its product.
  const uses = new Map<string, number>();
  for (const { option, code } of priceRows) if (option) uses.set(codeId(code), (uses.get(codeId(code)) || 0) + 1);
  return readPublishedProducts().flatMap((product) => {
    const rows: Partial<PriceRow>[] = rowsByProduct.get(product.id) ?? [{}];
    const { width, depth, height } = product.size ?? {};
    const known = width && depth && height ? { width, length: null, height, depth, cabinet: null } : null;
    return rows.map(({ code, option = "", size = null, details = [], listCents, dealPercent, stock = null, wait = "", sample = false, hidden = false }) => {
      const own = option && codeId(code!);
      const id = !own ? product.id : uses.get(own)! > 1 ? `${product.id}.${own}` : own;
      return {
        id, code: code || null, option, size: size ?? (option ? null : known), colors: product.colors, details, stock, wait, sample, hidden,
        name: option ? `${product.name} ${option}` : product.name,
        productId: product.id, productName: product.name, category: product.category, categoryName: product.categoryName,
        href: `/products/${product.slug}${option ? `?size=${id}` : ''}`,
        image: product.images[0],
        price: listCents ? priceFor(listCents, discountPercent, dealPercent) : null,
        ...(product.boxSquareFeet ? { boxSquareFeet: product.boxSquareFeet } : {}),
        ...(fillsFrame(product.category, product.images[0]) ? { fills: true } : {}),
      };
    });
  });
}

/** The products behind the ids in a cart. Ids the store cannot sell now are left out, and so are sizes that are out of stock. */
export const findShopItems = (ids: Iterable<string>, discountPercent = 0): ShopItem[] => findAnyItems(ids, discountPercent).filter(({ stock }) => stock !== "out-of-stock");
/** The same with what is out of stock, so a cart can say which product it was. */
export function findAnyItems(ids: Iterable<string>, discountPercent = 0): ShopItem[] {
  const items = new Map(getShopItems(discountPercent).map((item) => [item.id, item]));
  return [...new Set(ids)].flatMap((id) => {
    const requested = readRequestedId(id);
    const item = items.get(requested?.productId ?? id);
    if (!item || !requested) return item ?? [];
    const allowed: string[] = measuresFor(item.category), names = Object.keys(requested.measures);
    if (names.length && !(takesRequestedSize(item) && names.every((name) => allowed.includes(name)))) return [];
    return !requested.color || (asksForColor(item) && colorOf(item, requested.color)) ? withRequest(item, requested.measures, requested.color) : [];
  });
}
