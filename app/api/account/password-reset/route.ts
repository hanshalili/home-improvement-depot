import { z } from "zod";
import { PASSWORD_MAX } from "@/lib/password";
import { assertPerson } from "@/lib/server/bot-check";
import { completeCustomerReset, requestCustomerReset } from "@/lib/server/customer-accounts";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

const headers = { "Cache-Control": "no-store" };
/** Long enough to cover sending the email, so the answer does not reveal whether the address has an account. */
const ANSWER_MS = 2500;

/** Asks for a link. */
export async function POST(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    consumeRequestLimits(request, "customer-reset");
    const parsed = z.object({ email: z.email().max(254), check: z.string().max(2048).default("") }).strict().safeParse(await readJson(request, 4096));
    if (!parsed.success) throw new ApiError(422, "Enter a valid email address.", { email: ["Enter a valid email address."] });
    await assertPerson(parsed.data.check, "reset", request);
    const [testEmail] = await Promise.all([requestCustomerReset(parsed.data.email), new Promise((resolve) => setTimeout(resolve, ANSWER_MS))]);
    return Response.json({ testEmail }, { status: 202, headers });
  } catch (error) { return errorResponse(error); }
}

/** Uses the link. The customer then signs in with the new password. */
export async function PUT(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    consumeRequestLimits(request, "customer-link");
    const parsed = z.object({ token: z.string().max(100), password: z.string().max(PASSWORD_MAX) }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "This link is not complete. Please open it from the email again.");
    await completeCustomerReset(parsed.data.token, parsed.data.password);
    return Response.json({}, { headers });
  } catch (error) { return errorResponse(error); }
}
