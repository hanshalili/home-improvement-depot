import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { retryNotification } from "@/lib/server/outbox";
import { assertSameOrigin, consumeRateLimit, readJson } from "@/lib/server/security";

export const runtime = "nodejs";

export async function POST(request: Request, {params}: {params:Promise<{id:string}>}) {
  try {
    const owner = requireOwner(request);
    assertSameOrigin(request);
    consumeRateLimit(`notification-retry:${owner.id}`,20,15*60*1000);
    const {id} = await params;
    if (!z.uuid().safeParse(id).success) throw new ApiError(422,"Choose a valid inquiry notification.");
    if (!z.object({}).strict().safeParse(await readJson(request,512)).success) throw new ApiError(422,"The retry request must be an empty JSON object.");
    const result = retryNotification(id,owner.id,request.headers.get("idempotency-key") || "");
    return Response.json(result,{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) { return errorResponse(error); }
}
