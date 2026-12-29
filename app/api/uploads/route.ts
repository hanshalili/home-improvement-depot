import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readBytes } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";
import { saveUpload } from "@/lib/server/uploads";
import { MAX_FILE_BYTES } from "@/lib/uploads";

function nameOf(request: Request): string {
  try { return decodeURIComponent(request.headers.get("x-file-name") || ""); } catch { return ""; }
}

/** Takes one photo or PDF. It stays private, and only counts once a request that names it is sent. */
export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    consumeRequestLimits(request, "upload");
    return Response.json(saveUpload(await readBytes(request, MAX_FILE_BYTES), nameOf(request)), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
