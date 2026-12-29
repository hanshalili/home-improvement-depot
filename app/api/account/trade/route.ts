import { customerOf } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";
import { requestTrade } from "@/lib/server/trade";

export async function POST(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    const customer = customerOf(request);
    if (!customer) throw new ApiError(401, "Please sign in first.");
    consumeRequestLimits(request, "inquiry");
    return Response.json(requestTrade(await readJson(request, 2048), request.headers.get("idempotency-key") || "", customer), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
