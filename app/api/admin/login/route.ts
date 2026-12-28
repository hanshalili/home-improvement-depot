import { runtimeConfiguration } from "@/lib/server/runtime-config";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticateOwner, createSession, SESSION_COOKIE, SESSION_DURATION_SECONDS } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const bucket = consumeRequestLimits(request,"owner-login");
    const result = z.object({email:z.email().max(254),password:z.string().min(1).max(256)}).strict().safeParse(await readJson(request,2048));
    if (!result.success) throw new ApiError(422,"Enter your owner email and password.");
    const accountBucket = loginAccountBucket(result.data.email);
    consumeRateLimit(accountBucket,40,15*60*1000);
    const owner = authenticateOwner(result.data.email,result.data.password);
    const token = createSession(owner.id);
    clearRateLimit(bucket);
    clearRateLimit(accountBucket);
    const response = NextResponse.json({owner},{headers:{"Cache-Control":"no-store"}});
    response.cookies.set(SESSION_COOKIE,token,{httpOnly:true,secure: runtimeConfiguration().secure,sameSite:"strict",path:"/",maxAge:SESSION_DURATION_SECONDS});
    return response;
  } catch (error) { return errorResponse(error); }
}
