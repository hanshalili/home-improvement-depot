import { z } from "zod";
import { matchOrder, MAX_ORDER_ROWS, MAX_ORDER_TEXT, readOrderText } from "@/lib/order-list";
import { customerOf } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { getShopItems, requireShop } from "@/lib/server/shop";

const schema = z.object({ text: z.string().max(MAX_ORDER_TEXT), finish: z.string().max(180) }).strict();

/** Reads a typed or pasted list of codes and says what each line is. Nothing is saved or added to a cart here. */
export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) throw new ApiError(422, "This list is too long to read at once. Please split it in two.");
    const entries = readOrderText(parsed.data.text);
    if (entries.length > MAX_ORDER_ROWS) throw new ApiError(422, `Please check up to ${MAX_ORDER_ROWS} lines at a time.`);
    const rows = matchOrder(entries, getShopItems(customerOf(request)?.discountPercent), parsed.data.finish);
    return Response.json({ rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
