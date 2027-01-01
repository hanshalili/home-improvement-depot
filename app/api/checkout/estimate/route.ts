import { estimateCart } from "@/lib/server/checkout";
import { customerOf } from "@/lib/server/customers";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRateLimit, networkBucket, readJson, requestBucket } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    consumeRateLimit(requestBucket(request, "checkout-estimate"), 40, 15 * 60_000);
    const network = networkBucket(request, "checkout-estimate");
    if (network) consumeRateLimit(network, 40 * 5, 15 * 60_000);
    return Response.json(await estimateCart(await readJson(request, 32_768), customerOf(request)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
