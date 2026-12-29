import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getDatabase } from "./db";
import { notificationsConfigured, sendProblemAlert } from "./notification-transport";

/**
 * Error tracking without customer data. A problem is stored as the page or form, the kind of error and the line of
 * code. Error messages, form contents, addresses, links and visitor details are never stored, because each of them
 * can hold something about a customer.
 */
export type ProblemKind = "server" | "page" | "crash" | "form";
export interface Problem { id: string; title: string; what: string; detail: string; count: number; firstAt: number; lastAt: number }
interface ProblemRow { id: string; kind: ProblemKind; place: string; detail: string; count: number; first_at: number; last_at: number }

const HOUR = 60 * 60 * 1000;
const KEEP_MS = 30 * 24 * HOUR, MAX_KINDS = 200;
/** At most one email an hour, however much goes wrong. A failed email waits as long before it is tried again. */
export const ALERT_GAP_MS = HOUR;

// Words that may appear in a stored address. Any other part could be a private link, so it is replaced.
const WORDS = new Set("about account admin api cabinets cart checkout code collections confirm contact countertops customers delivery-returns design-services email files fixtures flooring forgot hardware inquiries invite levels login logout notification notifications order order-list orders outdoor-living password-reset pay payment payments people photos price-list privacy problems products quote quotes ready report-problem reset search second-step send-list sheet signup stock store trade uploads webhook".split(" "));
const ERRORS = new Set(["AggregateError", "ApiError", "DOMException", "Error", "EvalError", "RangeError", "ReferenceError", "SecurityError", "StripeError", "SyntaxError", "TimeoutError", "TypeError", "URIError", "ZodError"]);

export function placeOf(path: string): string {
  const parts = path.split(/[?#]/)[0].split("/").filter(Boolean).slice(0, 6);
  return `/${parts.map((part) => WORDS.has(part) ? part : "…").join("/")}`;
}
const errorName = (error: unknown): string => error instanceof Error && ERRORS.has(error.name) ? error.name : "Error";
/** The newest step of the stack that names a script. Only a file name and numbers are read, never the message above it. */
function spotOf(error: unknown): string {
  if (!(error instanceof Error) || typeof error.stack !== "string") return "";
  const steps = error.stack.slice(error.stack.indexOf(error.message) + error.message.length);
  return /^\s*at [^\n]*?([\w.-]{1,80}\.(?:[cm]?js|tsx?):\d{1,7}:\d{1,7})\)?$/m.exec(steps)?.[1] ?? "";
}

function save(kind: ProblemKind, path: string, parts: (string | number)[], now: number): void {
  const place = placeOf(path), detail = parts.filter(Boolean).join(" · ");
  const id = createHash("sha256").update(`${kind}\n${place}\n${detail}`).digest("hex").slice(0, 32);
  const db = getDatabase();
  db.prepare("DELETE FROM site_problems WHERE last_at<?").run(now - KEEP_MS);
  if (Number(db.prepare("SELECT COUNT(*) AS n FROM site_problems").get()!.n) >= MAX_KINDS) db.prepare("DELETE FROM site_problems WHERE id=(SELECT id FROM site_problems WHERE id<>? ORDER BY last_at LIMIT 1)").run(id);
  db.prepare("INSERT INTO site_problems(id,kind,place,detail,count,first_at,last_at) VALUES(?,?,?,?,1,?,?) ON CONFLICT(id) DO UPDATE SET count=count+1,last_at=excluded.last_at").run(id, kind, place, detail, now, now);
}

/** Never throws: a failure to take notes must not become the customer's problem. */
function saveQuietly(...input: Parameters<typeof save>): void {
  try { save(...input); } catch { console.error("A website problem could not be recorded."); }
}

const requests = new AsyncLocalStorage<{ error?: unknown }>();
/** Remembers the cause of a failed answer until the request ends, when its address is known. */
export function noteError(error: unknown): void { const request = requests.getStore(); if (request) request.error = error; }

/** Runs one request and records it when the website answers that it failed. */
export function watchRequest(request: Request, operation: () => Promise<Response>): Promise<Response> {
  const noted: { error?: unknown } = {}, path = new URL(request.url).pathname;
  return requests.run(noted, async () => {
    let response: Response;
    try { response = await operation(); }
    catch (error) { saveQuietly("server", path, [errorName(error), spotOf(error)], Date.now()); throw error; }
    // Pages report themselves through instrumentation.ts, and the uptime check follows /api/health.
    if (response.status >= 500 && path.startsWith("/api/") && path !== "/api/health") saveQuietly("server", path, [response.status, noted.error ? errorName(noted.error) : "", spotOf(noted.error)], Date.now());
    return response;
  });
}

export function recordPageError(error: unknown, path: string, now = Date.now()): void {
  if (!path.startsWith("/api/")) saveQuietly("page", path, [errorName(error), spotOf(error)], now);
}

export const reportInput = z.object({
  kind: z.enum(["crash", "form"]),
  place: z.string().max(300).startsWith("/"),
  error: z.string().max(60).optional(),
  spot: z.string().max(110).regex(/^[\w.-]+\.js:\d{1,7}:\d{1,7}$/).optional(),
  status: z.number().int().min(0).max(599).optional(),
}).strict();

export function recordReport({ kind, place, error, spot, status }: z.infer<typeof reportInput>, now = Date.now()): void {
  save(kind, place, kind === "form" ? [status ? String(status) : "no answer"] : [error && ERRORS.has(error) ? error : "Error", spot ?? ""], now);
}

const NAMES: Record<string, string> = {
  "/": "Home page", "/cart": "Cart page", "/products": "Product list", "/products/…": "Product page", "/admin": "Dashboard", "/search": "Search page",
  "/api/quotes": "Quote request form", "/api/inquiries": "Contact and request form", "/api/uploads": "Adding a photo or PDF", "/api/cart": "Cart prices", "/api/search": "Search", "/api/payments/checkout": "Payment button", "/api/payments/webhook": "Payment confirmation", "/api/account/trade": "Trade account form",
};
const WHAT: Record<ProblemKind, string> = {
  server: "The website could not finish the request.", page: "The page did not open correctly.",
  crash: "Something on the page stopped working in a visitor's browser.", form: "A customer pressed send and it did not go through.",
};
const present = (row: ProblemRow): Problem => ({ id: row.id, title: NAMES[row.place] ?? (row.place.startsWith("/collections/") ? "Collection page" : row.place.startsWith("/api/admin") ? "Dashboard" : `Page ${row.place}`), what: WHAT[row.kind], detail: `${row.place} · ${row.detail}`, count: row.count, firstAt: row.first_at, lastAt: row.last_at });

export function listProblems(now = Date.now()): Problem[] {
  return (getDatabase().prepare("SELECT id,kind,place,detail,count,first_at,last_at FROM site_problems WHERE last_at>=? ORDER BY last_at DESC LIMIT 50").all(now - KEEP_MS) as unknown as ProblemRow[]).map(present);
}
/** A problem that comes back after this counts as new and is emailed again. */
export function clearProblems(): void { getDatabase().prepare("DELETE FROM site_problems").run(); }

/** When the next email about new problems is due, or null when there is nothing to tell. */
export function problemAlertDue(now = Date.now()): number | null {
  if (!notificationsConfigured()) return null;
  const row = getDatabase().prepare("SELECT SUM(emailed_at IS NULL) AS waiting,MAX(tried_at) AS tried FROM site_problems").get()!;
  return Number(row.waiting) ? Math.max(now, Number(row.tried ?? 0) + ALERT_GAP_MS) : null;
}

/** One email for everything new since the last one. Each problem is emailed once. */
export async function sendProblemAlerts(now = Date.now(), send?: typeof fetch): Promise<boolean> {
  const due = problemAlertDue(now);
  if (due === null || due > now) return false;
  const db = getDatabase();
  const rows = db.prepare("SELECT id,kind,place,detail,count,first_at,last_at FROM site_problems WHERE emailed_at IS NULL ORDER BY last_at DESC").all() as unknown as ProblemRow[];
  const mark = (column: "tried_at" | "emailed_at") => { for (const { id } of rows) db.prepare(`UPDATE site_problems SET ${column}=? WHERE id=?`).run(now, id); };
  mark("tried_at");
  try { await sendProblemAlert(randomUUID(), rows.map(present), send); }
  catch { console.warn("A website problem email could not be sent."); return false; }
  mark("emailed_at");
  return true;
}
