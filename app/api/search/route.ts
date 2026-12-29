import { getProducts } from "@/lib/catalog";
import { toSearchIndex } from "@/lib/search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The products and the searches worth suggesting, so the search box can answer while someone types. */
export function GET() {
  return Response.json(toSearchIndex(getProducts()), { headers: { "Cache-Control": "private, max-age=300" } });
}
