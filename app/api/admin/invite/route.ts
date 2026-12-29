import { z } from "zod";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { acceptInvite } from "@/lib/server/people";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
/** An invited person chooses a password. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    consumeRequestLimits(request, "owner-reset");
    const parsed = z.object({ token: z.string().max(100), password: z.string().min(14).max(256) }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "Use a password of at least 14 characters.");
    const { email } = acceptInvite(parsed.data.token, parsed.data.password);
    return Response.json({ message: `You're in. Sign in with ${email} and your new password. Then open "Second sign-in step" at the bottom of the dashboard to protect it with your phone.` }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
