import { runtimeConfiguration } from "@/lib/server/runtime-config";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticateOwner, createSession, SESSION_COOKIE, SESSION_DURATION_SECONDS } from "@/lib/server/auth";
import { checkSecondStep, secondStepStatus } from "@/lib/server/second-step";
import { tellOwner } from "@/lib/server/owner-recovery";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const bucket = consumeRequestLimits(request,"owner-login");
    const result = z.object({email:z.email().max(254),password:z.string().min(1).max(256),code:z.string().min(1).max(40).optional()}).strict().safeParse(await readJson(request,2048));
    if (!result.success) throw new ApiError(422,"Enter your owner email and password.");
    const accountBucket = loginAccountBucket(result.data.email);
    consumeRateLimit(accountBucket,40,15*60*1000);
    const owner = authenticateOwner(result.data.email,result.data.password);
    if (secondStepStatus(owner.id).active) {
      // Only someone with the right password learns that a code is needed.
      if (!result.data.code) return NextResponse.json({secondStep:true},{headers:{"Cache-Control":"no-store"}});
      if (checkSecondStep(owner.id,result.data.code) === "backup") {
        const left = secondStepStatus(owner.id).backupCodesLeft;
        await tellOwner(owner.email,"A backup code was used to sign in",`Someone signed in to the Home Improvement Depot dashboard with a backup code. Unused backup codes left: ${left}.\n\nIf this was not you, change your password right away. To make new codes, open "Second sign-in step" at the bottom of the dashboard.`);
      }
    }
    const token = createSession(owner.id);
    clearRateLimit(bucket);
    clearRateLimit(accountBucket);
    const response = NextResponse.json({owner},{headers:{"Cache-Control":"no-store"}});
    response.cookies.set(SESSION_COOKIE,token,{httpOnly:true,secure: runtimeConfiguration().secure,sameSite:"strict",path:"/",maxAge:SESSION_DURATION_SECONDS});
    return response;
  } catch (error) { return errorResponse(error); }
}
