import { z } from "zod";
import { customerResponse } from "@/lib/server/customer-response";
import { createCustomer } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readJson } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  password: z.string().min(10, "Use at least 10 characters.").max(256),
}).strict();

export async function POST(request: Request) {
  try {
    requireAccounts();
    assertSameOrigin(request);
    consumeRequestLimits(request, "customer-signup");
    const parsed = schema.safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(422, "Enter your name, a valid email, and a password of at least 10 characters.", z.flattenError(parsed.error).fieldErrors);
    const customer = createCustomer(parsed.data);
    return customerResponse(customer.id, { message: "Your account is ready." }, 201);
  } catch (error) { return errorResponse(error); }
}
