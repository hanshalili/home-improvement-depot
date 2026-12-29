import { requireOwner } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";
import { saveStock } from "@/lib/server/stock";

export async function PUT(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireOwner(request);
    return Response.json({ message: saveStock(await readJson(request, 200_000), owner.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
