import { getProducts } from "@/lib/catalog";
import { fillsFrame } from "@/lib/photos";
import { searchCodes, sitePages, toSearchIndex } from "@/lib/search";
import { getStoreSettings } from "@/lib/server/store-settings";
import { getShopItems, shopEnabled } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The products and the searches worth suggesting, so the search box can answer while someone types. */
export function GET() {
  const products = getProducts(), { items, terms } = toSearchIndex(products);
  return Response.json({ items: items.map((item, at) => fillsFrame(products[at].category, item.image) ? { ...item, fills: true } : item), terms, codes: searchCodes(getShopItems()), pages: sitePages(shopEnabled(), Boolean(shopEnabled() && (getStoreSettings().delivery || getStoreSettings().returns))) }, { headers: { "Cache-Control": "private, max-age=300" } });
}
