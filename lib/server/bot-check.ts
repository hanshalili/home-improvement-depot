import { ApiError } from "./errors";
import { runtimeConfiguration } from "./runtime-config";

type Environment = Readonly<Record<string, string | undefined>>;
/** Cloudflare's published practice keys, which let everyone through. They never count on a public address. */
const PRACTICE_KEY = /^[123]x0{10,}/;

export function botCheckConfigured(environment: Environment = process.env): boolean {
  const { TURNSTILE_SITE_KEY: site, TURNSTILE_SECRET_KEY: secret } = environment;
  if (!site || !secret) return false;
  return !(PRACTICE_KEY.test(site) || PRACTICE_KEY.test(secret)) || runtimeConfiguration(environment).loopback;
}
/** The public half of the key pair, for the browser. */
export const botCheckKey = (): string | null => botCheckConfigured() ? process.env.TURNSTILE_SITE_KEY! : null;

/** Asks Cloudflare Turnstile whether a person sent this form. */
export async function assertPerson(token: string, action: "signup" | "reset", request: Request, send: typeof fetch = globalThis.fetch): Promise<void> {
  const { origin, loopback, trustedIpHeader } = runtimeConfiguration();
  if (!botCheckConfigured()) {
    if (loopback) return;
    throw new ApiError(503, "The bot check is not available. Please try again later.");
  }
  if (!token) throw new ApiError(403, "Please complete the check that you are a person, then try again.");
  const secret = process.env.TURNSTILE_SECRET_KEY!, address = trustedIpHeader && request.headers.get(trustedIpHeader);
  let result: { success?: boolean; hostname?: string; action?: string };
  try {
    const response = await send("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token, ...(address ? { remoteip: address } : {}) }), signal: AbortSignal.timeout(8000),
    });
    result = await response.json() as typeof result;
  } catch { throw new ApiError(503, "The bot check is not available. Please try again later."); }
  // A pass from another website or another form is not accepted here.
  const ours = PRACTICE_KEY.test(secret) || (result.hostname === new URL(origin).hostname && result.action === action);
  if (result.success !== true || !ours) throw new ApiError(403, "We could not confirm that you are a person. Please try again.");
}
