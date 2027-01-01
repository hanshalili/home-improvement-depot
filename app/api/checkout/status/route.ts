import { checkReceipt } from "@/lib/server/checkout";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRateLimit, networkBucket, readJson, requestBucket } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    consumeRateLimit(requestBucket(request, "checkout-status"), 40, 15 * 60_000);
    const network = networkBucket(request, "checkout-status");
    if (network) consumeRateLimit(network, 40 * 5, 15 * 60_000);
    return Response.json(await checkReceipt(await readJson(request, 32_768)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
