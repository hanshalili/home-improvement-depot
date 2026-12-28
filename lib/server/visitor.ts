import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { dataKey } from "./privacy";

export const VISITOR_COOKIE = "hid_visitor";
export const VISITOR_MAX_AGE_SECONDS = 24 * 60 * 60;
const sign = (payload: string): string => createHmac("sha256", dataKey()).update(`hidepot-visitor-v1:${payload}`).digest("base64url");

export function issueVisitorToken(now = Date.now()): string {
  const payload = `v1.${Math.floor(now / 1000)}.${randomBytes(24).toString("base64url")}`;
  return `${payload}.${sign(payload)}`;
}

export function visitorId(token: string | undefined, now = Date.now()): string | null {
  if (!token || token.length > 150) return null;
  const match = /^(v1\.([0-9]{10,11})\.([A-Za-z0-9_-]{32}))\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const issuedAt = Number(match[2]) * 1000;
  if (issuedAt > now + 60_000 || issuedAt + VISITOR_MAX_AGE_SECONDS * 1000 <= now) return null;
  const signature = Buffer.from(match[4], "base64url");
  if (signature.toString("base64url") !== match[4]) return null;
  const expected = Buffer.from(sign(match[1]), "base64url");
  return signature.length === expected.length && timingSafeEqual(signature, expected) ? match[3] : null;
}

export function visitorTokenFromRequest(request: Request): string | undefined {
  return request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${VISITOR_COOKIE}=`))?.slice(VISITOR_COOKIE.length + 1);
}
