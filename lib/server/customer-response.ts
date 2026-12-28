import { runtimeConfiguration } from "./runtime-config";
import { NextResponse } from "next/server";
import { createCustomerSession, CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS } from "./customers";

export function customerResponse(customerId: string | null, body: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  response.cookies.set(CUSTOMER_COOKIE, customerId ? createCustomerSession(customerId) : "", {
    httpOnly: true, secure: runtimeConfiguration().secure, sameSite: "strict", path: "/", maxAge: customerId ? CUSTOMER_SESSION_SECONDS : 0,
  });
  return response;
}
