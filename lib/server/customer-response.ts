import { z } from "zod";
import { validPhone } from "../phone-number";
import { runtimeConfiguration } from "./runtime-config";
import { NextResponse } from "next/server";
import { createCustomerSession, CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS } from "./customers";

/** What a customer tells us about themselves. The phone number is optional and is not checked with a text. */
export const customerDetails = {
  name: z.string().trim().min(2, "Enter your name.").max(120),
  phone: z.string().trim().max(40).refine((value) => !value || validPhone(value), "Enter a full phone number, or leave it empty.").default(""),
};

export function customerResponse(customerId: string | null, body: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  // Lax, so someone who arrives from an email or a search is still signed in. Every change also checks where it came from.
  response.cookies.set(CUSTOMER_COOKIE, customerId ? createCustomerSession(customerId) : "", {
    httpOnly: true, secure: runtimeConfiguration().secure, sameSite: "lax", path: "/", maxAge: customerId ? CUSTOMER_SESSION_SECONDS : 0,
  });
  return response;
}
