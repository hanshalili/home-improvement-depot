import { z } from "zod";
import { PASSWORD_MAX } from "@/lib/password";
import { tokenFromRequest } from "@/lib/server/auth";
import { changeCustomerPassword, changeDetails, deleteCustomer, requestEmailChange } from "@/lib/server/customer-accounts";
import { customerDetails, customerResponse } from "@/lib/server/customer-response";
import { customerOf, CUSTOMER_COOKIE } from "@/lib/server/customers";
import { ApiError, errorResponse } from "@/lib/server/errors";
import { assertSameOrigin, consumeRequestLimits, readJson, senderBucket } from "@/lib/server/security";
import { requireAccounts } from "@/lib/server/shop";

const currentPassword = z.string().min(1, "Enter your current password.").max(PASSWORD_MAX);
const schema = z.discriminatedUnion("change", [
  z.object({ change: z.literal("details"), ...customerDetails }).strict(),
  z.object({ change: z.literal("email"), email: z.email("Enter a valid email address.").max(254), currentPassword }).strict(),
  z.object({ change: z.literal("password"), password: z.string().max(PASSWORD_MAX), currentPassword }).strict(),
]);

function signedIn(request: Request) {
  requireAccounts();
  assertSameOrigin(request);
  const customer = customerOf(request);
  if (!customer) throw new ApiError(401, "Please sign in first.");
  consumeRequestLimits(request, "customer-change");
  return customer;
}

export async function PATCH(request: Request) {
  try {
    const customer = signedIn(request);
    const parsed = schema.safeParse(await readJson(request, 4096));
    if (!parsed.success) throw new ApiError(422, "Please check the highlighted fields.", z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
    const input = parsed.data;
    let testEmail;
    if (input.change === "details") changeDetails(customer, input);
    else if (input.change === "email") testEmail = await requestEmailChange(customer, input.email, input.currentPassword, senderBucket(request));
    else await changeCustomerPassword(customer, input.currentPassword, input.password, tokenFromRequest(request, CUSTOMER_COOKIE)!);
    return Response.json({ testEmail }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    const customer = signedIn(request);
    const parsed = z.object({ currentPassword }).strict().safeParse(await readJson(request, 1024));
    if (!parsed.success) throw new ApiError(422, "Enter your current password.", { currentPassword: ["Enter your current password."] });
    await deleteCustomer(customer, parsed.data.currentPassword);
    return customerResponse(null, {});
  } catch (error) { return errorResponse(error); }
}
