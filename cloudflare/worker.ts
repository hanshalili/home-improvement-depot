import handler from "vinext/server/fetch-handler";
import { createCloudflareDatabase, type CloudflareDatabaseStorage } from "../lib/server/db-cloudflare";
import { runWithDatabase, type Database } from "../lib/server/db";
import { bootstrapOwner } from "../lib/server/bootstrap-owner";
import { recoverOwner } from "../lib/server/owner-recovery";
import { problemAlertDue, sendProblemAlerts, watchRequest } from "../lib/server/problems";
import { runtimeConfiguration } from "../lib/server/runtime-config";
import { processNotificationOutbox } from "../lib/server/outbox";
import { MAX_NOTIFICATION_ATTEMPTS } from "../lib/server/notification-state";
import { notificationsConfigured, runWithNotificationEnvironment, type CloudflareEmailBinding } from "../lib/server/notification-transport";

interface Assets { fetch(request: Request): Promise<Response> }
interface Environment {
  ASSETS: Assets;
  APP_ORIGIN?: string;
  DATA_ENCRYPTION_KEY?: string;
  BOOTSTRAP_OWNER?: string;
  /** A new value of 16 or more characters lets a locked-out owner back in, once. */
  OWNER_RECOVERY?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD_BASE64?: string;
  RESEND_API_KEY?: string;
  NOTIFICATION_FROM?: string;
  NOTIFICATION_EMAIL?: string;
  NOTIFICATION_PROVIDER?: string;
  EMAIL?: CloudflareEmailBinding;
  [name: string]: unknown;
}
interface StoreStub { fetch(request: Request): Promise<Response> }
interface Context {
  waitUntil(operation: Promise<unknown>): void;
  exports: { Store: { getByName(name: string): StoreStub } };
}
interface StoreState {
  storage: CloudflareDatabaseStorage & {
    getAlarm(): Promise<number | null>;
    setAlarm(time: number): Promise<void>;
    deleteAlarm(): Promise<void>;
  };
  waitUntil(operation: Promise<unknown>): void;
}

/** Keep continuation/pull callbacks in the same object's database context. */
function scopedResponse(response: Response, database: Database, environment: Environment): Response {
  if (!response.body) return response;
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      return runWithNotificationEnvironment(environment, () => runWithDatabase(database, async () => {
        try {
          const next = await reader.read();
          if (next.done) controller.close(); else controller.enqueue(next.value);
        } catch (error) { controller.error(error); }
      }));
    },
    cancel(reason) { return runWithNotificationEnvironment(environment, () => runWithDatabase(database, () => reader.cancel(reason))); },
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/**
 * All dynamic work runs inside the SQLite Durable Object's CPU allowance. Its
 * database is request-scoped; no request changes a global database or env value.
 */
export class Store {
  private readonly database: Database;
  private ready = false;

  constructor(private readonly state: StoreState, private readonly environment: Environment) {
    this.database = createCloudflareDatabase(state.storage);
  }

  private initialize(): void {
    if (this.ready) return;
    runtimeConfiguration();
    if (!/^[a-fA-F0-9]{64}$/.test(this.environment.DATA_ENCRYPTION_KEY || "")) {
      throw new Error("Configure DATA_ENCRYPTION_KEY before using the Cloudflare runtime.");
    }
    bootstrapOwner({
      BOOTSTRAP_OWNER: this.environment.BOOTSTRAP_OWNER,
      ADMIN_EMAIL: this.environment.ADMIN_EMAIL,
      ADMIN_PASSWORD_BASE64: this.environment.ADMIN_PASSWORD_BASE64,
    });
    recoverOwner({ OWNER_RECOVERY: this.environment.OWNER_RECOVERY, ADMIN_EMAIL: this.environment.ADMIN_EMAIL, ADMIN_PASSWORD_BASE64: this.environment.ADMIN_PASSWORD_BASE64 });
    this.ready = true;
  }

  private async scheduleNotifications(): Promise<void> {
    const configured = notificationsConfigured(this.environment);
    const row = this.database.prepare(`SELECT MIN(
      CASE WHEN state='sending' THEN COALESCE(lease_expires_at,next_attempt_at) ELSE next_attempt_at END
      ) AS due FROM (SELECT state,attempts,next_attempt_at,lease_expires_at FROM notification_outbox
        UNION ALL SELECT state,attempts,next_attempt_at,lease_expires_at FROM customer_outbox)
      WHERE state='sending' OR (?=1 AND state IN ('pending','failed') AND attempts<?)`)
      .get(configured ? 1 : 0, MAX_NOTIFICATION_ATTEMPTS);
    const times = [row?.due, problemAlertDue()].filter((time) => time !== null && time !== undefined).map(Number);
    if (!times.length) {
      if (await this.state.storage.getAlarm() !== null) await this.state.storage.deleteAlarm();
      return;
    }
    // A small floor avoids an immediate busy loop and limits each alarm's batch.
    const due = Math.max(Date.now() + 1000, Math.min(...times));
    const current = await this.state.storage.getAlarm();
    if (current === null || current > due || current < Date.now()) await this.state.storage.setAlarm(due);
  }

  async fetch(request: Request): Promise<Response> {
    return runWithNotificationEnvironment(this.environment, () => runWithDatabase(this.database, async () => {
      try {
        this.initialize();
        const context = { waitUntil: this.state.waitUntil.bind(this.state) };
        const response = await watchRequest(request, () => handler.fetch(request, this.environment, context));
        await this.scheduleNotifications();
        return scopedResponse(response, this.database, this.environment);
      } catch {
        // Log only a diagnostic message, never request bodies, tokens, or secrets.
        console.error("Cloudflare application request failed. Check runtime settings and persistent storage.");
        return Response.json({ message: "The service is temporarily unavailable. Please try again shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
    }));
  }

  async alarm(): Promise<void> {
    return runWithNotificationEnvironment(this.environment, () => runWithDatabase(this.database, async () => {
      this.initialize();
      const result = await processNotificationOutbox({ batchSize: 10 });
      if (result.attentionRequired) console.warn("Staff notification queue requires owner review.");
      await sendProblemAlerts();
      await this.scheduleNotifications();
    }));
  }
}

const worker = {
  async fetch(request: Request, environment: Environment, context: Context): Promise<Response> {
    const url = new URL(request.url);
    const canonical = environment.APP_ORIGIN ? new URL(environment.APP_ORIGIN) : null;
    if (canonical && url.hostname === `www.${canonical.hostname}`) {
      return Response.redirect(`${canonical.origin}${url.pathname}${url.search}`, 308);
    }
    const headers = new Headers(request.headers);
    // Cloudflare replaces CF-Connecting-IP at ingress. Do not accept competing
    // client-supplied proxy identities; local workerd may legitimately omit it.
    headers.delete("x-real-ip");
    headers.delete("x-forwarded-for");
    headers.delete("forwarded");
    const forwarded = new Request(request, { headers });
    return context.exports.Store.getByName("primary").fetch(forwarded);
  },
};

export default worker;
