import { AsyncLocalStorage } from "node:async_hooks";

export interface StaffEmail {
  from: string;
  to: string;
  subject: string;
  text: string;
  headers: Record<string, string>;
}
export interface CloudflareEmailBinding {
  send(message: StaffEmail): Promise<unknown>;
}
export interface NotificationEnvironment {
  NOTIFICATION_PROVIDER?: string;
  NOTIFICATION_FROM?: string;
  NOTIFICATION_EMAIL?: string;
  RESEND_API_KEY?: string;
  APP_ORIGIN?: string;
  EMAIL?: CloudflareEmailBinding;
}
const context = new AsyncLocalStorage<NotificationEnvironment>();

/** Keep non-string email capabilities and private recipient settings request-scoped. */
export function runWithNotificationEnvironment<T>(environment: NotificationEnvironment, operation: () => T): T {
  return context.run(environment, operation);
}

const mailbox = (value: string | undefined): boolean => Boolean(value && value.length <= 254 && !/[\u0000-\u0020\u007f]/.test(value) && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(value));

/** Resend accepts one display-name sender; Cloudflare continues to require a bare mailbox. */
function resendSender(value: string | undefined): boolean {
  if (mailbox(value)) return true;
  if (!value || value.length > 512 || /[\u0000-\u001f\u007f]/.test(value)) return false;
  const match = /^(.+?)\s*<([^<>]+)>$/.exec(value);
  if (!match || !mailbox(match[2])) return false;
  const name = match[1].trim();
  // Quoted labels may contain commas; unquoted separators must never introduce another address.
  return name.startsWith('"')
    ? /^"[^"\\<>]+"$/.test(name) && name.slice(1,-1).trim().length > 0
    : name.length > 0 && /^[^<>,;:@"\\]+$/.test(name);
}

export function notificationConfiguration(environment: NotificationEnvironment = context.getStore() || {
  NOTIFICATION_PROVIDER: process.env.NOTIFICATION_PROVIDER,
  NOTIFICATION_FROM: process.env.NOTIFICATION_FROM,
  NOTIFICATION_EMAIL: process.env.NOTIFICATION_EMAIL,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  APP_ORIGIN: process.env.APP_ORIGIN,
}) {
  // Resend remains the default for existing Node deployments; never silently switch providers.
  const provider = environment.NOTIFICATION_PROVIDER || "resend";
  let origin: string | null = null;
  try {
    const url = new URL(environment.APP_ORIGIN || "");
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) origin = url.origin;
  } catch { /* An invalid admin link must not create a supposedly configured transport. */ }
  const senderValid = provider === "resend" ? resendSender(environment.NOTIFICATION_FROM) : mailbox(environment.NOTIFICATION_FROM);
  const configured = Boolean(origin && senderValid && mailbox(environment.NOTIFICATION_EMAIL) && (
    provider === "cloudflare" ? typeof environment.EMAIL?.send === "function" : provider === "resend" && environment.RESEND_API_KEY
  ));
  return {provider, configured, origin, environment};
}

export function notificationsConfigured(environment?: NotificationEnvironment): boolean {
  return notificationConfiguration(environment).configured;
}

/** Error messages can contain destinations, bodies, and tokens: only allowlisted codes leave the adapter. */
export function notificationFailureDiagnostic(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const known = new Set(["E_SENDER_NOT_VERIFIED", "E_SENDER_DOMAIN_NOT_AVAILABLE", "E_SENDER_DOMAIN_NOT_CONFIGURED", "E_EMAIL_SENDING_NOT_READY", "E_RECIPIENT_NOT_ALLOWED", "E_RECIPIENT_PLAN_RESTRICTED", "E_RECIPIENT_SUPPRESSED", "E_ACCOUNT_SUSPENDED", "E_DELIVERY_FAILED", "E_RATE_LIMIT_EXCEEDED", "E_DAILY_LIMIT_EXCEEDED", "E_INTERNAL_SERVER_ERROR", "E_VALIDATION_ERROR"]);
  return known.has(code) ? `Email provider rejected this attempt (${code}).` : "Delivery failed; check provider configuration.";
}

export async function sendStaffAlert(
  notice: {id: string; reference: string; type: string},
  send: typeof fetch = globalThis.fetch,
): Promise<void> {
  const {provider, configured, origin, environment} = notificationConfiguration();
  if (!configured) throw new Error("Notification transport is not configured.");
  const message: StaffEmail = {
    from: environment.NOTIFICATION_FROM!, to: environment.NOTIFICATION_EMAIL!,
    subject: `New ${notice.type} request · ${notice.reference}`,
    text: `A new ${notice.type} request is ready for review.\nReference: ${notice.reference}\n\nSign in to the owner workspace: ${origin}/admin\n\nCustomer contact and project details are available only in the authenticated workspace.`,
    // CF owns Message-ID. This stable correlation header does not guarantee provider deduplication.
    headers: {"X-Notification-ID": notice.id, "Auto-Submitted": "auto-generated"},
  };
  if (provider === "cloudflare") {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        environment.EMAIL!.send(message),
        new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error("Email provider timed out.")), 20_000); }),
      ]);
    } finally { if (timeout !== undefined) clearTimeout(timeout); }
    return;
  }
  const response = await send("https://api.resend.com/emails", {
    method: "POST",
    headers: {Authorization: `Bearer ${environment.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": notice.id},
    body: JSON.stringify({...message, to: [message.to]}), signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("provider-rejected");
}
