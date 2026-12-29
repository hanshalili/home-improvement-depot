import { getProducts } from "@/lib/catalog";
import { searchCodes, toSearchIndex } from "@/lib/search";
import { getShopItems } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The products and the searches worth suggesting, so the search box can answer while someone types. */
export function GET() {
  return Response.json({ ...toSearchIndex(getProducts()), codes: searchCodes(getShopItems()) }, { headers: { "Cache-Control": "private, max-age=300" } });
}
