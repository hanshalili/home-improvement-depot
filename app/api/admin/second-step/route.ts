import { z } from "zod";
import { authenticateOwner, requireOwner, tokenFromRequest, tokenHash } from "@/lib/server/auth";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { tellOwner } from "@/lib/server/owner-recovery";
import { checkSecondStep, confirmSecondStep, newBackupCodes, secondStepStatus, startSecondStep, turnOffSecondStep } from "@/lib/server/second-step";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";

export const runtime = "nodejs";
const password = z.string().min(1).max(256);
const code = z.string().min(1).max(40);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), password }).strict(),
  z.object({ action: z.literal("confirm"), code }).strict(),
  z.object({ action: z.literal("new-codes"), password, code }).strict(),
  z.object({ action: z.literal("turn-off"), password, code }).strict(),
]);
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = requireOwner(request);
    const parsed = input.safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "Fill in every field and try again.");
    const body = parsed.data;
    if (body.action === "confirm") {
      confirmSecondStep(owner.id, body.code, tokenHash(tokenFromRequest(request)!));
      await tellOwner(owner.email, "The second sign-in step is on", "The Home Improvement Depot dashboard now asks for a code from your phone after the password. Keep your backup codes somewhere safe, because each one can replace the phone once.\n\nIf this was not you, contact whoever manages the website right away.");
      return Response.json({ message: "The second step is on. Other devices were signed out." }, { headers });
    }
    // Password guesses here share the sign-in limits, even with a session left open on a shared computer.
    const bucket = consumeRequestLimits(request, "owner-login");
    const account = loginAccountBucket(owner.email);
    consumeRateLimit(account, 40, 15 * 60 * 1000);
    try { authenticateOwner(owner.email, body.password); } catch { throw new ApiError(403, "Your password is incorrect."); }
    clearRateLimit(bucket); clearRateLimit(account);
    if (body.action === "start") return Response.json(startSecondStep(owner), { headers });
    if (!secondStepStatus(owner.id).active) throw new ApiError(409, "The second step is off.");
    checkSecondStep(owner.id, body.code);
    if (body.action === "new-codes") return Response.json({ backupCodes: newBackupCodes(owner.id), message: "These replace all your earlier backup codes." }, { headers });
    turnOffSecondStep(owner.id);
    await tellOwner(owner.email, "The second sign-in step was turned off", "The Home Improvement Depot dashboard now asks only for the password.\n\nIf this was not you, change your password right away.");
    return Response.json({ message: "The second step is off." }, { headers });
  } catch (error) { return errorResponse(error); }
}
