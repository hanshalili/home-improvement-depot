import { offerOf, priceFor } from "../shop";
import type { Offer, ShopItem } from "../shop";
import { readPublishedProducts } from "./catalog";
import { ApiError } from "./errors";
import { getPriceRows } from "./price-list";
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
  const rowsByProduct = Map.groupBy(getPriceRows(), (row) => row.productId);
  return readPublishedProducts().flatMap((product) => {
    const rows: Partial<PriceRow>[] = rowsByProduct.get(product.id) ?? [{}];
    return rows.map(({ code, option = "", size = null, details = [], listCents, stock = null, wait = "", sample = false }) => {
      const id = option ? code!.toLowerCase() : product.id;
      return {
        id, code: code || null, option, size, details, stock, wait, sample,
        name: option ? `${product.name} ${option}` : product.name,
        productId: product.id, productName: product.name, category: product.category, categoryName: product.categoryName,
        href: size ? `/shop/${id}` : `/products/${product.slug}`,
        image: product.images[0],
        price: listCents ? priceFor(listCents, discountPercent) : null,
      };
    });
  });
}

export function offersByProduct(items: ShopItem[]): Map<string, Offer> {
  return new Map([...Map.groupBy(items, (item) => item.productId)].map(([id, choices]) => [id, offerOf(choices)]));
}
