import { priceFor } from "../shop";
import type { ShopItem } from "../shop";
import { measuresFor, readRequestedId, takesRequestedSize, withRequestedSize } from "../requested-size";
import { readPublishedProducts } from "./catalog";
import { ApiError } from "./errors";
import { codeId, getPriceRows, showsHiddenSizes } from "./price-list";
import type { PriceRow } from "./price-list";
import { runtimeConfiguration } from "./runtime-config";

/** Some prices are samples, so the shop also refuses to run on any address outside this computer. */
export function shopEnabled(environment: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return environment.SHOP_PREVIEW === "true" && runtimeConfiguration(environment).loopback;
}

export function requireShop(): void {
  if (!shopEnabled()) throw new ApiError(404, "This page is not available.");
}

/** Every published product can be bought. One that is missing from the price list simply has no price yet. */
export function getShopItems(discountPercent = 0): ShopItem[] {
  if (!shopEnabled()) return [];
  const priceRows = getPriceRows();
  const showHidden = showsHiddenSizes();
  const rowsByProduct = Map.groupBy(priceRows.filter(({ hidden }) => showHidden || !hidden), (row) => row.productId);
  // Vendors use one code for the same cabinet in every color, so a shared code also needs its product.
  const uses = new Map<string, number>();
  for (const { option, code } of priceRows) if (option) uses.set(codeId(code), (uses.get(codeId(code)) || 0) + 1);
  return readPublishedProducts().flatMap((product) => {
    const rows: Partial<PriceRow>[] = rowsByProduct.get(product.id) ?? [{}];
    return rows.map(({ code, option = "", size = null, details = [], listCents, stock = null, wait = "", sample = false, hidden = false }) => {
      const own = option && codeId(code!);
      const id = !own ? product.id : uses.get(own)! > 1 ? `${product.id}.${own}` : own;
      return {
        id, code: code || null, option, size, details, stock, wait, sample, hidden,
        name: option ? `${product.name} ${option}` : product.name,
        productId: product.id, productName: product.name, category: product.category, categoryName: product.categoryName,
        href: `/products/${product.slug}${option ? `?size=${id}` : ''}`,
        image: product.images[0],
        price: listCents ? priceFor(listCents, discountPercent) : null,
      };
    });
  });
}

/** The products behind the ids in a cart. Ids the store cannot sell are left out. */
export function findShopItems(ids: Iterable<string>, discountPercent = 0): ShopItem[] {
  const items = new Map(getShopItems(discountPercent).map((item) => [item.id, item]));
  return [...new Set(ids)].flatMap((id) => {
    const requested = readRequestedId(id);
    const item = items.get(requested?.productId ?? id);
    if (!item || !requested) return item ?? [];
    const allowed: string[] = measuresFor(item.category);
    return takesRequestedSize(item) && Object.keys(requested.measures).every((name) => allowed.includes(name)) ? withRequestedSize(item, requested.measures) : [];
  });
}
