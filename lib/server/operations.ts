import { getNotificationQueueStats } from "./notification-state";
import { getDatabase } from "./db";
import { runtimeConfiguration } from "./runtime-config";

export const OVERDUE_NOTIFICATION_MS = 15 * 60 * 1000;

export interface OperationsSnapshot {
  status: "ok" | "attention";
  checkedAt: string;
  emailConfigured: boolean;
  queue: ReturnType<typeof getNotificationQueueStats>;
  overdue: number;
  issues: string[];
}

export function getOperationsSnapshot(now = Date.now()): OperationsSnapshot {
  runtimeConfiguration();
  const queue = getNotificationQueueStats(now);
  const overdue = Number((getDatabase().prepare("SELECT COUNT(*) AS count FROM notification_outbox WHERE state IN ('pending','failed') AND attempts<5 AND next_attempt_at<=?").get(now - OVERDUE_NOTIFICATION_MS) as { count: number }).count);
  const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.NOTIFICATION_FROM && process.env.NOTIFICATION_EMAIL);
  const issues: string[] = [];
  if (!emailConfigured) issues.push("email_provider_unconfigured");
  if (queue.deadLetter) issues.push("notifications_exhausted");
  if (queue.stalled) issues.push("notification_leases_expired");
  if (overdue) issues.push("notification_worker_overdue");
  return { status: issues.length ? "attention" : "ok", checkedAt: new Date(now).toISOString(), emailConfigured, queue, overdue, issues };
}
