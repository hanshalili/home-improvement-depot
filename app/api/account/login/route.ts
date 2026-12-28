import { z } from "zod";
import { customerResponse } from "@/lib/server/customer-response";
import { authenticateCustomer } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, clearRateLimit, consumeRateLimit, consumeRequestLimits, loginAccountBucket, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

const schema = z.object({ email: z.email().max(254), password: z.string().min(1).max(256) }).strict();

export async function POST(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    const bucket = consumeRequestLimits(request, "customer-login");
    const parsed = schema.safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "Enter your email and password.");
    const accountBucket = loginAccountBucket(parsed.data.email, "customer");
    consumeRateLimit(accountBucket, 40, 15 * 60 * 1000);
    const customer = authenticateCustomer(parsed.data.email, parsed.data.password);
    clearRateLimit(bucket);
    clearRateLimit(accountBucket);
    return customerResponse(customer.id, { message: "Welcome back." });
  } catch (error) { return errorResponse(error); }
}
