import { getProducts } from "@/lib/catalog";
import { fillsFrame } from "@/lib/photos";
import { searchCodes, sitePages, toSearchIndex, withSizeCodes } from "@/lib/search";
import { spanishEnabled } from "@/lib/server/language";
import { codesInSpanish, pagesInSpanish, SPANISH } from "@/lib/server/search-es";
import { getStoreSettings } from "@/lib/server/store-settings";
import { getShopItems, shopEnabled } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The products and the searches worth suggesting, so the search box can answer while someone types. The language is in the address, because a browser keeps the answer for a while. */
export function GET(request: Request) {
  const spanish = spanishEnabled() && new URL(request.url).searchParams.get("lang") === "es";
  const products = getProducts(), { items, terms } = toSearchIndex(products, spanish ? SPANISH : undefined);
  const shopItems = getShopItems(), codes = searchCodes(shopItems), pages = sitePages(shopEnabled(), Boolean(shopEnabled() && (getStoreSettings().delivery || getStoreSettings().returns)));
  return Response.json({ items: withSizeCodes(items, shopItems).map((item, at) => fillsFrame(products[at].category, item.image) ? { ...item, fills: true } : item), terms, codes: spanish ? codesInSpanish(codes) : codes, pages: spanish ? pagesInSpanish(pages) : pages }, { headers: { "Cache-Control": "private, max-age=300" } });
}
