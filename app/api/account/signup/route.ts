import { z } from "zod";
import { PASSWORD_MAX } from "@/lib/password";
import { assertPerson } from "@/lib/server/bot-check";
import { confirmSignup, startSignup } from "@/lib/server/customer-accounts";
import { customerDetails, customerResponse } from "@/lib/server/customer-response";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readJson, senderBucket } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";
import { visitorId, visitorTokenFromRequest } from "@/lib/server/visitor";

const schema = z.object({ ...customerDetails, email: z.email("Enter a valid email address.").max(254), password: z.string().max(PASSWORD_MAX), check: z.string().max(2048).default("") }).strict();
const visitor = (request: Request) => visitorId(visitorTokenFromRequest(request))!;

/** Asks for an account. The answer is the same whether or not the address already has one. */
export async function POST(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    consumeRequestLimits(request, "customer-signup");
    const parsed = schema.safeParse(await readJson(request, 8192));
    if (!parsed.success) throw new ApiError(422, "Please check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
    const { check, ...input } = parsed.data;
    await assertPerson(check, "signup", request);
    const testEmail = await startSignup(input, visitor(request), senderBucket(request));
    return Response.json({ testEmail }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

/** Uses the link from the email. This is what creates the account. */
export async function PUT(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    consumeRequestLimits(request, "customer-link");
    const parsed = z.object({ token: z.string().max(100), password: z.string().max(PASSWORD_MAX).optional() }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "This link is not complete. Please open it from the email again.");
    return customerResponse(confirmSignup(parsed.data.token, visitor(request), parsed.data.password), {}, 201);
  } catch (error) { return errorResponse(error); }
}
