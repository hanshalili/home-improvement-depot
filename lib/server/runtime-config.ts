export interface RuntimeConfiguration {
  origin: string;
  loopback: boolean;
  /** True on HTTPS, which every public address must use. Sign-in cookies then travel only over HTTPS. */
  secure: boolean;
  trustProxy: boolean;
  trustedIpHeader: string | null;
}

/** Validate operator-controlled security settings without trusting request headers. */
export function runtimeConfiguration(environment: Readonly<Record<string, string | undefined>> = process.env): RuntimeConfiguration {
  const production = environment.NODE_ENV === "production";
  if (production && !environment.APP_ORIGIN) throw new Error("APP_ORIGIN is required in production.");
  let url: URL;
  try { url = new URL(environment.APP_ORIGIN || "http://127.0.0.1:3000"); }
  catch { throw new Error("APP_ORIGIN must be a valid HTTP or HTTPS origin."); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error("APP_ORIGIN must contain only an HTTP or HTTPS origin.");
  }
  const hostname = url.hostname.toLowerCase();
  const loopback = hostname === "localhost" || hostname === "[::1]" || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(hostname);
  const trustProxy = environment.TRUST_PROXY === "true";
  const header = environment.TRUSTED_IP_HEADER?.trim().toLowerCase() || null;
  if (header && !["x-real-ip", "x-forwarded-for", "cf-connecting-ip"].includes(header)) {
    throw new Error("TRUSTED_IP_HEADER must be x-real-ip, x-forwarded-for, or cf-connecting-ip.");
  }
  if (trustProxy && !header) throw new Error("Set TRUSTED_IP_HEADER to the single-IP header replaced by the trusted reverse proxy.");
  if (production && !loopback) {
    if (url.protocol !== "https:") throw new Error("Public production APP_ORIGIN must use HTTPS.");
    if (!trustProxy || !header) throw new Error("Public production requires TRUST_PROXY=true and a proxy-replaced TRUSTED_IP_HEADER.");
  }
  if (production && !/^[a-fA-F0-9]{64}$/.test(environment.DATA_ENCRYPTION_KEY || "")) {
    throw new Error("Production requires a valid DATA_ENCRYPTION_KEY.");
  }
  return { origin: url.origin, loopback, secure: url.protocol === "https:", trustProxy, trustedIpHeader: trustProxy ? header : null };
}

export function assertRuntimeConfiguration(): void { runtimeConfiguration(); }
