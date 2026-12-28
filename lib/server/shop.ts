import sample from "../../data/shop-sample.json";
import { priceFor } from "../shop";
import type { FrontRow, ShopGroup, ShopItem } from "../shop";
import { readPublishedProducts } from "./catalog";
import { ApiError } from "./errors";
import { runtimeConfiguration } from "./runtime-config";

/** The prices are samples, so the shop also refuses to run on any address outside this computer. */
export function shopEnabled(environment: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return environment.SHOP_PREVIEW === "true" && runtimeConfiguration(environment).loopback;
}

export function requireShop(): void {
  if (!shopEnabled()) throw new ApiError(404, "This page is not available.");
}

export const SHOP_PRODUCT_ID = sample.productId;

export function getShopItems(discountPercent = 0): ShopItem[] {
  const line = shopEnabled() ? readPublishedProducts().find((product) => product.id === sample.productId) : undefined;
  if (!line) return [];
  return sample.items.map(({ listCents, group, front, ...item }) => ({
    ...item,
    slug: item.sku.toLowerCase(),
    group: group as ShopGroup,
    front: front as FrontRow[],
    image: line.images[0],
    lineName: line.name,
    price: priceFor(listCents, discountPercent),
  }));
}
