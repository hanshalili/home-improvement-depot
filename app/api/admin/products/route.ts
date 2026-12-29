import { requireOwner } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { createProduct } from "@/lib/server/products";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

/** Adds a product. Its photos, sizes and prices are filled in afterwards, on the product's own page in the dashboard. */
export async function POST(request: Request) {
  try {
    requireShop(); assertSameOrigin(request); const owner = requireOwner(request);
    const product = createProduct(await readJson(request, 16_384), owner.id);
    return Response.json({ id: product.id, message: `${product.name} is added. Add its photos and sizes below.` }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
