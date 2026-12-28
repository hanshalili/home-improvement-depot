import { customerOf } from "@/lib/server/customers";
import { errorResponse } from "@/lib/server/errors";
import { requestQuote } from "@/lib/server/quotes";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    consumeRequestLimits(request, "inquiry");
    const { reference, message, replayed } = requestQuote(await readJson(request, 32_768), request.headers.get("idempotency-key") || "", customerOf(request));
    return Response.json({ reference, message }, { status: replayed ? 200 : 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
