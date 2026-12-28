import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { MAX_DISCOUNT_PERCENT, setCustomerDiscount } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

const schema = z.object({ discountPercent: z.number().int().min(0).max(MAX_DISCOUNT_PERCENT) }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireOwner(request);
    const parsed = schema.safeParse(await readJson(request, 1024));
    if (!parsed.success) throw new ApiError(422, `Enter a whole-number discount from 0 to ${MAX_DISCOUNT_PERCENT}.`);
    const { id } = await context.params;
    setCustomerDiscount(id, parsed.data.discountPercent, owner.id);
    return Response.json({ message: "Customer discount saved.", discountPercent: parsed.data.discountPercent }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
