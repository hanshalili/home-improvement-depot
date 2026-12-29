import { getProducts } from "@/lib/catalog";
import { searchCodes, sitePages, toSearchIndex } from "@/lib/search";
import { getStoreSettings } from "@/lib/server/store-settings";
import { getShopItems, shopEnabled } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The products and the searches worth suggesting, so the search box can answer while someone types. */
export function GET() {
  return Response.json({ ...toSearchIndex(getProducts()), codes: searchCodes(getShopItems()), pages: sitePages(shopEnabled(), Boolean(shopEnabled() && (getStoreSettings().delivery || getStoreSettings().returns))) }, { headers: { "Cache-Control": "private, max-age=300" } });
}
