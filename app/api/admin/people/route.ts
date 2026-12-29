import { z } from "zod";
import { authenticateOwner, requireStoreOwner } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { invitePerson, inviteInput, removePerson } from "@/lib/server/people";
import { requireCodeWhenOn } from "@/lib/server/second-step";
import { runtimeConfiguration } from "@/lib/server/runtime-config";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = requireStoreOwner(request);
    const parsed = inviteInput.safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, parsed.error.issues[0]?.message || "Check the details and try again.");
    // Giving access needs the owner's password, not just a dashboard left open.
    const bucket = consumeRequestLimits(request, "owner-login"), account = loginAccountBucket(owner.email);
    consumeRateLimit(account, 40, 15 * 60 * 1000);
    try { authenticateOwner(owner.email, parsed.data.password); } catch { throw new ApiError(403, "Your password is incorrect."); }
    clearRateLimit(bucket); clearRateLimit(account);
    requireCodeWhenOn(owner.id, parsed.data.code);
    const token = invitePerson(owner, parsed.data);
    return Response.json({ link: `${runtimeConfiguration().origin}/admin/invite#${token}`, message: `Send this link to ${parsed.data.name} yourself. It works once, for 7 days, and is not shown again.` }, { headers });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = requireStoreOwner(request);
    const parsed = z.object({ id: z.uuid() }).strict().safeParse(await readJson(request, 1024));
    if (!parsed.success) throw new ApiError(422, "Choose a person.");
    removePerson(owner, parsed.data.id);
    return Response.json({ message: "Removed. They can no longer open the dashboard." }, { headers });
  } catch (error) { return errorResponse(error); }
}
