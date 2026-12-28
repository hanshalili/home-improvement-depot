import { tokenFromRequest } from "@/lib/server/auth";
import { customerResponse } from "@/lib/server/customer-response";
import { CUSTOMER_COOKIE, deleteCustomerSession } from "@/lib/server/customers";
import { errorResponse } from "@/lib/server/errors";
import { assertSameOrigin } from "@/lib/server/security";
import { requireShop } from "@/lib/server/shop";

export async function POST(request: Request) {
  try {
    requireShop();
    assertSameOrigin(request);
    deleteCustomerSession(tokenFromRequest(request, CUSTOMER_COOKIE));
    return customerResponse(null, { message: "Signed out." });
  } catch (error) { return errorResponse(error); }
}
