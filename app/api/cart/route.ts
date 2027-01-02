import { z } from "zod";
import { MAX_CART_LINES } from "@/lib/quote";
import { customerOf } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { findAnyItems, requireShop } from "@/lib/server/shop";

const schema = z.object({ ids: z.array(z.string().max(180)).max(MAX_CART_LINES) }).strict();

/** Looks up the products in a cart at this visitor's own prices. Products that are gone are left out, and the ones out of stock come on their own. */
export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) throw new ApiError(422, "This cart could not be read.");
    const customer = customerOf(request), known = findAnyItems(parsed.data.ids, customer?.discountPercent);
    const [items, outOfStock] = [false, true].map((out) => known.filter(({ stock }) => (stock === "out-of-stock") === out));
    return Response.json({
      items, outOfStock,
      customer: customer && { name: customer.name, email: customer.email, phone: customer.phone, discountPercent: customer.discountPercent, levelName: customer.levelName },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
