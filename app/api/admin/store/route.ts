import { requireStoreOwner } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";
import { saveStoreSettings } from "@/lib/server/store-settings";

export async function PUT(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireStoreOwner(request);
    saveStoreSettings(await readJson(request, 16_384), owner.id);
    return Response.json({ message: "Saved. The website now shows it." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
