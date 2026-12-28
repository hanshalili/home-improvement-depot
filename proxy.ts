import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { issueVisitorToken, visitorId, VISITOR_COOKIE, VISITOR_MAX_AGE_SECONDS } from "./lib/server/visitor";
import { runtimeConfiguration } from "./lib/server/runtime-config";
import { measurementId, analyticsAllowedPath } from "./lib/analytics";

export function proxy(request: NextRequest) {
  const runtime = runtimeConfiguration();
  const nonce = randomBytes(18).toString("base64");
  const development = process.env.NODE_ENV !== "production";
  const analytics = Boolean(measurementId(process.env.GA_MEASUREMENT_ID || process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID)) && analyticsAllowedPath(request.nextUrl.pathname);
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${development ? " 'unsafe-eval'" : ""}${analytics ? " https://www.googletagmanager.com" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${development ? " ws: wss:" : ""}${analytics ? " https://www.google-analytics.com https://region1.google-analytics.com" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(development ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  headers.set("x-site-pathname", request.nextUrl.pathname);
  const response = NextResponse.next({ request: { headers } });
  const documentRequest = request.method === "GET" && !request.nextUrl.pathname.startsWith("/api/");
  if (documentRequest && !visitorId(request.cookies.get(VISITOR_COOKIE)?.value)) {
    response.cookies.set(VISITOR_COOKIE, issueVisitorToken(), {
      httpOnly: true, secure: new URL(runtime.origin).protocol === "https:", sameSite: "lax", path: "/", maxAge: VISITOR_MAX_AGE_SECONDS,
    });
    response.headers.set("Cache-Control", "private, no-store");
  }
  response.headers.set("Content-Security-Policy", policy);
  // Shop pages show prices that belong to one signed-in customer, so nothing may store them.
  if (/^\/(admin|api|shop|account|cart)(\/|$)/.test(request.nextUrl.pathname)) {
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|media/|robots.txt|sitemap.xml).*)"],
};
