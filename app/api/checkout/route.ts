import { checkOutCart } from "@/lib/server/checkout";
import { customerOf } from "@/lib/server/customers";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRateLimit, networkBucket, readJson, requestBucket } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    consumeRateLimit(requestBucket(request, "checkout"), 12, 15 * 60_000);
    const network = networkBucket(request, "checkout");
    if (network) consumeRateLimit(network, 12 * 5, 15 * 60_000);
    return Response.json(await checkOutCart(await readJson(request, 32_768), customerOf(request)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
