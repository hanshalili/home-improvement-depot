import { runtimeConfiguration } from "@/lib/server/runtime-config";
import { NextResponse } from "next/server";
import { createSession, requireOwner, SESSION_COOKIE, SESSION_DURATION_SECONDS } from "@/lib/server/auth";
import { tellOwner } from "@/lib/server/owner-recovery";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { changeOwnerLogin, ownerLoginInput } from "@/lib/server/owner-login";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = requireOwner(request);
    // Password guesses here share the sign-in limits.
    const bucket = consumeRequestLimits(request, "owner-login");
    const accountBucket = loginAccountBucket(owner.email);
    consumeRateLimit(accountBucket, 40, 15 * 60 * 1000);
    const parsed = ownerLoginInput.safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, parsed.error.issues[0]?.message || "Check the sign-in details and try again.");
    const updated = changeOwnerLogin(owner, parsed.data);
    await tellOwner(owner.email, "Your dashboard sign-in was changed", "The sign-in for your Home Improvement Depot dashboard account was just changed, and every other device was signed out.\n\nIf this was not you, contact whoever manages the website right away.");
    // This browser stays signed in, so a mistyped email can still be corrected.
    const token = createSession(updated.id);
    clearRateLimit(bucket);
    clearRateLimit(accountBucket);
    const response = NextResponse.json({ owner: updated, message: `Saved. Sign in with ${updated.email} from now on. All other devices were signed out.` }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: runtimeConfiguration().secure, sameSite: "strict", path: "/", maxAge: SESSION_DURATION_SECONDS });
    return response;
  } catch (error) { return errorResponse(error); }
}
