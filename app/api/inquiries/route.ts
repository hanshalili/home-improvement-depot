import { saveInquiry } from "@/lib/server/inquiries";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";
import { errorResponse } from "@/lib/server/errors";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    consumeRequestLimits(request,"inquiry");
    const saved = saveInquiry(await readJson(request),request.headers.get("idempotency-key") || "");
    const {replayed,...body} = saved;
    return Response.json(body,{status:replayed ? 200 : 201,headers:{"Cache-Control":"no-store"}});
  } catch (error) { return errorResponse(error); }
}
