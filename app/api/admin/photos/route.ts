import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { MAX_PHOTO_BYTES, savePhoto } from "@/lib/server/products";
import { assertSameOrigin, consumeRateLimit, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    const owner = requireOwner(request);
    consumeRateLimit(`photos:${owner.id}`, 200, 60 * 60_000);
    const parsed = z.object({ data: z.base64() }).strict().safeParse(await readJson(request, Math.ceil(MAX_PHOTO_BYTES * 4 / 3) + 1024));
    if (!parsed.success) throw new ApiError(422, "Choose a photo.");
    return Response.json({ path: savePhoto(parsed.data.data) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
