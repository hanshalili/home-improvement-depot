import { createHmac } from "node:crypto";
import { getDatabase, transaction } from "./db";
import { dataKey } from "./privacy";
import { ApiError } from "./errors";
import { isIP } from "node:net";
import { runtimeConfiguration } from "./runtime-config";
import { visitorId, visitorTokenFromRequest } from "./visitor";

const digestIdentity = (scope: string, identity: string): string => `${scope}:${createHmac("sha256", dataKey()).update(identity).digest("hex")}`;

export function requestBucket(request: Request, scope: string): string {
  runtimeConfiguration();
  const id = visitorId(visitorTokenFromRequest(request));
  if (!id) throw new ApiError(428, "Please refresh this website before trying again. Cookies are required to protect your request.");
  return digestIdentity(scope, `visitor:${id}`);
}

/** Only an explicitly configured, proxy-replaced single-IP header is accepted. */
export function networkBucket(request: Request, scope: string): string | null {
  const config = runtimeConfiguration();
  if (!config.trustedIpHeader) return null;
  const address = request.headers.get(config.trustedIpHeader)?.trim().toLowerCase() || "";
  if (!isIP(address)) throw new ApiError(503, "The website's request protection is unavailable. Please try again later.");
  return digestIdentity(scope, `network:${networkOf(address)}`);
}

/** One home or office holds a whole block of IPv6 addresses, so the block counts as one network. */
export function networkOf(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail] = address.split("%")[0].split("::"), start = head ? head.split(":") : [], end = tail ? tail.split(":") : [];
  const groups = tail === undefined ? start : [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end];
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}

/** Who is asking, for limits that must not let one person use up another person's share. */
export const senderBucket = (request: Request): string => networkBucket(request, "sender") ?? requestBucket(request, "sender");

export function consumeRequestLimits(request: Request, scope: "inquiry" | "owner-login" | "owner-reset" | "customer-login" | "customer-signup" | "customer-reset" | "customer-link" | "customer-change" | "upload"): string {
  const visitorBucket = requestBucket(request, scope);
  const network = networkBucket(request, scope);
  // Network budgets are deliberately higher than per-visitor budgets, so a shared
  // household or office does not inherit another customer's small allowance.
  // Making accounts is what automated programs want most, so one network gets fewer of those.
  if (network) consumeRateLimit(network, scope === "customer-signup" ? 30 : 120, 15 * 60 * 1000);
  consumeRateLimit(visitorBucket, scope === "upload" ? 30 : scope === "inquiry" ? 12 : 8, 15 * 60 * 1000);
  return visitorBucket;
}

export function loginAccountBucket(email: string, kind: "owner" | "customer" = "owner"): string {
  return digestIdentity(`${kind}-account`, email.trim().toLowerCase());
}

export function consumeRateLimit(bucket: string, maximum: number, windowMs: number, now = Date.now()): void {
  transaction((db) => {
    db.prepare("DELETE FROM rate_limits WHERE resets_at <= ?").run(now);
    const row = db.prepare("SELECT count,resets_at FROM rate_limits WHERE bucket=?").get(bucket) as {count:number;resets_at:number} | undefined;
    if (row && row.count >= maximum) throw new ApiError(429, "Too many requests. Please wait a few minutes and try again.");
    db.prepare("INSERT INTO rate_limits(bucket,count,resets_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1").run(bucket, now + windowMs);
  });
}

export function clearRateLimit(bucket: string): void { getDatabase().prepare("DELETE FROM rate_limits WHERE bucket=?").run(bucket); }

export function assertSameOrigin(request: Request): void {
  const expected = runtimeConfiguration().origin;
  const origin = request.headers.get("origin");
  if (!origin || origin !== expected) throw new ApiError(403, "This request must come from this website.");
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new ApiError(403, "Cross-site requests are not allowed.");
}

export async function readBytes(request: Request, maxBytes: number): Promise<Buffer> {
  const advertised = request.headers.get("content-length");
  if (advertised && Number(advertised) > maxBytes) throw new ApiError(413, "This request is too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "A request body is required.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) { await reader.cancel(); throw new ApiError(413, "This request is too large."); }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readJson(request: Request, maxBytes = 16_384): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ApiError(415, "Send this request as JSON.");
  const body = await readBytes(request, maxBytes);
  try { return JSON.parse(body.toString("utf8")); }
  catch { throw new ApiError(400, "The request contains invalid JSON."); }
}
