/** Decides when to email. Kept free of Cloudflare types so it can be tested on its own. */
export interface WatchState { failures: number; downSince: number | null; lastDownEmail: number | null; lastBackupEmail: number | null }
export interface Email { subject: string; text: string }
export type EmailKind = "down" | "recovered" | "backup";

export const EMPTY_STATE: WatchState = { failures: 0, downSince: null, lastDownEmail: null, lastBackupEmail: null };
/** One slow answer is not an outage: warn on the second failed check in a row. */
export const FAILURES_BEFORE_EMAIL = 2;
export const DOWN_REMINDER_MS = 6 * 60 * 60 * 1000;
export const BACKUP_OVERDUE_MS = 48 * 60 * 60 * 1000;
export const BACKUP_REMINDER_MS = 24 * 60 * 60 * 1000;

const clock = (time: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }).format(time);
const due = (last: number | null, every: number, now: number) => last === null || now - last >= every;

/** Returns the emails to send and the state to keep once each one has really been sent. */
export function decide(state: WatchState, now: number, problem: string | null, lastBackup: number | null, site: string): { state: WatchState; emails: (Email & { kind: EmailKind })[] } {
  const next = { ...state };
  const emails: (Email & { kind: EmailKind })[] = [];
  if (problem) {
    // Stop counting at the limit so a long outage does not write to storage every five minutes.
    next.failures = Math.min(state.failures + 1, FAILURES_BEFORE_EMAIL);
    next.downSince = state.downSince ?? now;
    if (next.failures >= FAILURES_BEFORE_EMAIL && due(state.lastDownEmail, DOWN_REMINDER_MS, now)) {
      emails.push({ kind: "down", subject: state.lastDownEmail === null ? "Your website is down" : "Your website is still down",
        text: `${site} is not working for customers.\n\nFirst noticed: ${clock(next.downSince)} (California time)\nWhat happened: ${problem}\n\nIt is checked every 5 minutes. You will get another email when it works again.` });
    }
  } else {
    if (state.lastDownEmail !== null) {
      emails.push({ kind: "recovered", subject: "Your website is working again", text: `${site} is working again.\n\nDown from ${clock(state.downSince ?? now)} to ${clock(now)} (California time).` });
    }
    next.failures = 0; next.downSince = null;
  }
  // Until the first backup has reported in there is nothing to compare with.
  if (lastBackup !== null && now - lastBackup > BACKUP_OVERDUE_MS) {
    if (due(state.lastBackupEmail, BACKUP_REMINDER_MS, now)) {
      emails.push({ kind: "backup", subject: "Your website backup is overdue", text: `The last good backup of customer requests was ${clock(lastBackup)} (California time).\n\nThe website itself is not affected. Turn on the Mac that makes the backups and connect it to the internet. If this email comes again tomorrow, the backup needs to be looked at.` });
    }
  } else next.lastBackupEmail = null;
  return { state: next, emails };
}

/** Record a sent email. An email that failed is not recorded, so the next check tries again. */
export function recordSent(state: WatchState, kind: EmailKind, now: number): WatchState {
  if (kind === "down") return { ...state, lastDownEmail: now };
  if (kind === "recovered") return { ...state, lastDownEmail: null };
  return { ...state, lastBackupEmail: now };
}

/** Checks the page customers see and the database behind it. Returns a plain description, or null when all is well. */
export async function findProblem(site: string, request: typeof fetch = fetch): Promise<string | null> {
  const get = (path: string) => request(`${site}${path}`, { redirect: "manual", headers: { "User-Agent": "home-improvement-depot-monitor", "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(20_000) });
  try {
    const page = await get("/");
    if (page.status !== 200) return `The home page answered with error ${page.status}.`;
    if (!(await page.text()).includes("Home Improvement Depot")) return "The home page opened but its content was missing.";
  } catch { return "The home page did not answer within 20 seconds."; }
  try {
    const health = await get("/api/health");
    const body = await health.json().catch(() => null) as { status?: string } | null;
    if (health.status !== 200 || body?.status !== "ok") return `The customer request system is not working (answer ${health.status}).`;
  } catch { return "The customer request system did not answer within 20 seconds."; }
  return null;
}
