import { z } from "zod";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { completePasswordReset, requestPasswordReset } from "@/lib/server/owner-recovery";
import { runtimeConfiguration } from "@/lib/server/runtime-config";
import { assertSameOrigin, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
/** Long enough to cover sending the email, so the answer does not reveal whether the address is an owner's. */
const ANSWER_MS = 2500;

/** Ask for a link. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    consumeRequestLimits(request, "owner-reset");
    const parsed = z.object({ email: z.email().max(254) }).strict().safeParse(await readJson(request, 1024));
    if (!parsed.success) throw new ApiError(422, "Enter your sign-in email.");
    consumeRateLimit(`reset:${loginAccountBucket(parsed.data.email)}`, 5, 60 * 60 * 1000);
    const sending = requestPasswordReset(parsed.data.email, runtimeConfiguration().origin);
    await Promise.all([sending, new Promise((resolve) => setTimeout(resolve, ANSWER_MS))]);
    return Response.json({ message: "If that is the dashboard's sign-in email, a link is on its way. It works for 30 minutes. Check the spam folder too." }, { headers });
  } catch (error) { return errorResponse(error); }
}

/** Use the link. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    consumeRequestLimits(request, "owner-reset");
    const parsed = z.object({ token: z.string().max(100), password: z.string().min(14).max(256) }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "Use a password of at least 14 characters.");
    await completePasswordReset(parsed.data.token, parsed.data.password);
    return Response.json({ message: "Your new password is saved. Every device was signed out." }, { headers });
  } catch (error) { return errorResponse(error); }
}
