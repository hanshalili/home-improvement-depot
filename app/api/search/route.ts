import { getProducts } from "@/lib/catalog";
import { toSearchItem } from "@/lib/search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every product's name, photo and search words, so the search box can answer while someone types. */
export function GET() {
  return Response.json(getProducts().map(toSearchItem), { headers: { "Cache-Control": "private, max-age=300" } });
}
