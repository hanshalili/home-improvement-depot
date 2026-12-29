import { z } from "zod";
import { requireStoreOwner } from "@/lib/server/auth";
import { MAX_DISCOUNT_PERCENT, setCustomerDiscount } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";
import { declineTrade } from "@/lib/server/trade";

const schema = z.union([
  z.object({ discountPercent: z.number().int().min(0).max(MAX_DISCOUNT_PERCENT) }).strict(),
  z.object({ levelId: z.uuid() }).strict(),
  z.object({ decline: z.literal(true) }).strict(),
]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    const owner = requireStoreOwner(request);
    const parsed = schema.safeParse(await readJson(request, 1024));
    if (!parsed.success) throw new ApiError(422, `Choose a level, or enter a whole-number discount from 0 to ${MAX_DISCOUNT_PERCENT}.`);
    const { id } = await context.params;
    if ("decline" in parsed.data) {
      declineTrade(id, owner.id);
      return Response.json({ message: "The trade request is declined. The customer keeps the regular prices." }, { headers: { "Cache-Control": "no-store" } });
    }
    const discountPercent = setCustomerDiscount(id, parsed.data, owner.id);
    return Response.json({ message: "Customer discount saved.", discountPercent }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
