import { z } from "zod";
import { PASSWORD_MAX } from "@/lib/password";
import { completeEmailChange } from "@/lib/server/customer-accounts";
import { customerOf } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

/** Uses the link that was sent to a new email address. */
export async function PUT(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    consumeRequestLimits(request, "customer-link");
    const parsed = z.object({ token: z.string().max(100), password: z.string().max(PASSWORD_MAX).optional() }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "This link is not complete. Please open it from the email again.");
    await completeEmailChange(parsed.data.token, customerOf(request), parsed.data.password);
    return Response.json({}, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
