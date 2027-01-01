import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { orderText, quoteSteps } from "../quote";
import type { QuoteOrder } from "../quote";
import { runtimeConfiguration } from "./runtime-config";
import { STAFF_FOOTER, staffEmailHtml } from "./staff-email";

export interface StaffEmail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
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
  /** "true" once the email plan can reach any customer. */
  CUSTOMER_EMAILS?: string;
  /** The address customers see and reply to. */
  CUSTOMER_EMAIL_ADDRESS?: string;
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
  CUSTOMER_EMAILS: process.env.CUSTOMER_EMAILS,
  CUSTOMER_EMAIL_ADDRESS: process.env.CUSTOMER_EMAIL_ADDRESS,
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

/**
 * Off unless switched on: Cloudflare's free email only reaches the store's own confirmed address, so
 * customers see their confirmation on the page until the paid plan is on.
 */
export function customerEmailAvailable(): boolean {
  return notificationConfiguration().environment.CUSTOMER_EMAILS === "true";
}

interface Notice {id: string; reference: string; type: string; order?: QuoteOrder; products?: string[]}
/** `items` is what was chosen without a cart, such as products on the request form or attached files. */
interface StaffNotice extends Notice {items?: string[]; received?: string; dueBy?: string; asked?: string; contact?: {name: string; phone?: string}}
const STAFF_TITLES: Record<string, string> = {quote: "New quote request", appointment: "New design appointment request"};

/** Quote requests stand out in a busy inbox: what was asked for comes first, and never who asked. */
function staffSubject({reference, type, products = []}: Notice): string {
  if (type !== "quote") return `New ${type} request · ${reference}`;
  if (!products.length) return `QUOTE REQUEST · ${reference}`;
  const first = products[0].replace(/\s+/g, " ").trim();
  const name = first.length > 60 ? `${first.slice(0, 57).trimEnd()}...` : first;
  return `QUOTE REQUEST: ${products.length === 1 ? name : `${products.length} products, ${name} + ${products.length - 1} more`} · ${reference}`;
}

/** Holds the order, and the customer's name and phone so the team can call back. The email address, delivery address and notes stay in the dashboard. */
export function sendStaffAlert(notice: StaffNotice, send?: typeof fetch): Promise<void> {
  const {id, reference, type, order, items = [], received, dueBy, asked, contact} = notice;
  const {origin, environment} = notificationConfiguration();
  // The part after # stays in the browser and opens this request once the owner is signed in.
  const title = STAFF_TITLES[type] || "New message from a customer", link = `${origin}/admin#${reference}`;
  return deliver(id, environment.NOTIFICATION_EMAIL!, staffSubject(notice),
    [
      [title, `Reference: ${reference}`, received && `Received: ${received}`, dueBy && `Quote promised by: ${dueBy}`, asked && `Requested date: ${asked}`, contact && `Customer: ${contact.name}`, contact && `Phone: ${contact.phone || "not given"}`].filter(Boolean).join("\n"),
      `Open this request: ${link}`,
      ...(order ? [orderText(order), `Before you send the quote:\n${quoteSteps(order).map((step) => `- ${step}`).join("\n")}`] : items.length ? [`What they chose:\n${items.map((item) => `- ${item}`).join("\n")}`] : []),
      STAFF_FOOTER,
    ].join("\n\n"), send, undefined, staffEmailHtml({title, reference, received, dueBy, asked, contact, link, order, items}));
}

/** For the person who looks after the website. Holds only what problems.ts stores, which is never about a customer. */
export function sendProblemAlert(id: string, problems: { title: string; what: string; detail: string; count: number }[], send?: typeof fetch): Promise<void> {
  const {origin, environment} = notificationConfiguration();
  const more = problems.length - 1;
  return deliver(id, environment.NOTIFICATION_EMAIL!, `WEBSITE PROBLEM: ${problems[0].title}${more ? ` + ${more} more` : ""}`,
    `Something on the website did not work.\n\n${problems.slice(0, 10).map(({title, what, detail, count}) => `${title}\n${what}${count > 1 ? ` It happened ${count} times.` : ""}\nFor the developer: ${detail}`).join("\n\n")}\n\nThe full list is in the dashboard under Sign-in & people: ${origin}/admin\n\nYou get one email about each problem, at most one an hour. This email never includes customer details.`, send);
}

const CONFIRMATIONS: Record<string, { name: string; next: string }> = {
  quote: { name: "quote request", next: "This is not a bill or an order. Our team will confirm prices, availability and delivery with you before anything is ordered." },
  appointment: { name: "design appointment request", next: "Your appointment is not set yet. Our team will contact you to confirm a time." },
  general: { name: "message", next: "Our team will contact you to discuss the next steps." },
};

/** The customer's own words are left out, so this form cannot be used to send someone else a message. */
export function sendCustomerConfirmation({id, reference, type, order, to}: Notice & {to: string}, send?: typeof fetch): Promise<void> {
  const {origin, environment} = notificationConfiguration();
  // A test website on this computer never writes to a real customer.
  const testing = Boolean(origin && ["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname));
  const {name, next} = CONFIRMATIONS[type] || CONFIRMATIONS.general;
  return deliver(id, testing ? environment.NOTIFICATION_EMAIL! : to, `${testing ? "[Test] " : ""}We received your ${name} · ${reference}`,
    `Thank you. Home Improvement Depot received your ${name}.\nReference: ${reference}\n\n${order ? `${orderText(order)}\n\n` : ""}${next}\n\nQuestions? Reply to this email, call (760) 688-4868 or visit 3751 S Dogwood Rd, El Centro, California.`, send,
    mailbox(environment.CUSTOMER_EMAIL_ADDRESS) ? environment.CUSTOMER_EMAIL_ADDRESS : undefined);
}

/** Sign-in emails for the dashboard owner, such as a link to choose a new password. */
export function sendOwnerEmail({id, to, subject, text}: {id: string; to: string; subject: string; text: string}, send?: typeof fetch): Promise<void> {
  return deliver(id, to, subject, text, send);
}

export interface CustomerMail { to: string; subject: string; text: string }
/**
 * Account emails for a customer. The website on this computer never writes to anyone: it hands the email back,
 * so the page can show it and the whole flow can be tried without a mail service.
 */
export async function sendAccountEmail(mail: CustomerMail, send?: typeof fetch): Promise<CustomerMail | undefined> {
  if (runtimeConfiguration().loopback) return mail;
  const address = notificationConfiguration().environment.CUSTOMER_EMAIL_ADDRESS;
  await deliver(randomUUID(), mail.to, mail.subject, mail.text, send, mailbox(address) ? address : undefined);
}

async function deliver(id: string, to: string, subject: string, text: string, send: typeof fetch = globalThis.fetch, address?: string, html?: string): Promise<void> {
  const {provider, configured, environment} = notificationConfiguration();
  if (!configured) throw new Error("Notification transport is not configured.");
  const message: StaffEmail = {
    from: address || environment.NOTIFICATION_FROM!, to, subject, text, ...(html ? {html} : {}), ...(address ? {replyTo: address} : {}),
    // CF owns Message-ID. This stable correlation header does not guarantee provider deduplication.
    headers: {"X-Notification-ID": id, "Auto-Submitted": "auto-generated"},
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
  const {replyTo, ...resend} = message;
  const response = await send("https://api.resend.com/emails", {
    method: "POST",
    headers: {Authorization: `Bearer ${environment.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": id},
    body: JSON.stringify({...resend, to: [to], ...(replyTo ? {reply_to: replyTo} : {})}), signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("provider-rejected");
}
