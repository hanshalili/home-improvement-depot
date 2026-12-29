import { decide, EMPTY_STATE, findProblem, recordSent, type WatchState } from "./watch";

interface Environment {
  SITE: string;
  SUBJECT_PREFIX: string;
  ALERT_FROM: string;
  ALERT_TO: string;
  BACKUP_REPORT_TOKEN: string;
  EMAIL: { send(message: { from: string; to: string; subject: string; text: string; headers: Record<string, string> }): Promise<unknown> };
}
interface Stub { fetch(request: Request): Promise<Response> }
interface Context { exports: { Watch: { getByName(name: string): Stub } } }
interface State { storage: { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> } }

/** Remembers what has already been reported, so one outage is one email and not one every five minutes. */
export class Watch {
  constructor(private readonly state: State, private readonly environment: Environment) {}

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === "/backup") {
      await this.state.storage.put("last-backup", Date.now());
      return new Response(null, { status: 204 });
    }
    const { SITE, SUBJECT_PREFIX, EMAIL, ALERT_FROM, ALERT_TO } = this.environment;
    const before = { ...EMPTY_STATE, ...await this.state.storage.get<WatchState>("watch") };
    const lastBackup = await this.state.storage.get<number>("last-backup") ?? null;
    const problem = await findProblem(SITE);
    const now = Date.now();
    const decision = decide(before, now, problem, lastBackup, SITE);
    let state = decision.state;
    let unsent = 0;
    for (const { kind, subject, text } of decision.emails) {
      try {
        await EMAIL.send({ from: ALERT_FROM, to: ALERT_TO, subject: SUBJECT_PREFIX + subject, text, headers: { "Auto-Submitted": "auto-generated" } });
        state = recordSent(state, kind, now);
      } catch { unsent += 1; }
    }
    if (JSON.stringify(state) !== JSON.stringify(before)) await this.state.storage.put("watch", state);
    console.log(JSON.stringify({ working: !problem, sent: decision.emails.length - unsent, unsent }));
    return new Response(null, { status: unsent ? 500 : 204 });
  }
}

async function sameToken(given: string, expected: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(expected)) return false;
  const [left, right] = (await Promise.all([given, expected].map(value => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))).map(hash => new Uint8Array(hash));
  return left.reduce((difference, byte, index) => difference | (byte ^ right[index]), 0) === 0;
}

/** Separate from the website on purpose: a broken website cannot report itself. */
const monitor = {
  async scheduled(_event: unknown, _environment: Environment, context: Context): Promise<void> {
    const response = await context.exports.Watch.getByName("primary").fetch(new Request("https://monitor.internal/check"));
    if (!response.ok) throw new Error("A warning email could not be sent. The next check tries again.");
  },
  /** The only thing the outside can do is report a finished backup, and only with the token. */
  async fetch(request: Request, environment: Environment, context: Context): Promise<Response> {
    const allowed = request.method === "POST" && new URL(request.url).pathname === "/backup"
      && await sameToken((request.headers.get("Authorization") || "").replace(/^Bearer /, ""), environment.BACKUP_REPORT_TOKEN || "");
    if (!allowed) return new Response("Not found", { status: 404 });
    return context.exports.Watch.getByName("primary").fetch(new Request("https://monitor.internal/backup"));
  },
};

export default monitor;
