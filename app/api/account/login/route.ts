import { z } from "zod";
import { PASSWORD_MAX } from "@/lib/password";
import { signInCustomer } from "@/lib/server/customer-accounts";
import { customerResponse } from "@/lib/server/customer-response";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson, senderBucket } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

const schema = z.object({ email: z.email().max(254), password: z.string().min(1).max(PASSWORD_MAX) }).strict();

export async function POST(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    const bucket = consumeRequestLimits(request, "customer-login");
    const parsed = schema.safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "Enter your email and password.");
    const accountBucket = loginAccountBucket(parsed.data.email, "customer");
    const from = `${accountBucket}:${senderBucket(request)}`;
    // One network alone cannot use up the password checks everyone shares.
    consumeRateLimit(`signin-burst:${senderBucket(request)}`, 10, 60_000);
    // Wrong tries count mostly by network, so a stranger cannot easily lock a customer out.
    consumeRateLimit(from, 20, 15 * 60 * 1000);
    consumeRateLimit(accountBucket, 200, 15 * 60 * 1000);
    const customer = signInCustomer(parsed.data.email, parsed.data.password);
    clearRateLimit(bucket);
    clearRateLimit(from);
    return customerResponse(customer.id, {});
  } catch (error) { return errorResponse(error); }
}
