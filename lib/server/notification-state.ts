import { getDatabase } from "./db";

export const MAX_NOTIFICATION_ATTEMPTS = 5;
export const MAX_MANUAL_NOTIFICATION_RETRIES = 3;
export const NOTIFICATION_RETRY_WINDOW_MS = 60 * 60 * 1000;
export type NotificationDeliveryState = "pending" | "sending" | "sent" | "failed" | "dead-letter";

export interface NotificationDetails {
  id: string;
  state: NotificationDeliveryState;
  attempts: number;
  totalAttempts: number;
  retryCycle: number;
  maxAttempts: number;
  retryable: boolean;
  exhausted: boolean;
  stalled: boolean;
  nextAttemptAt: number | null;
  leaseExpiresAt: number | null;
  lastError: string | null;
}

export interface NotificationQueueStats {
  queued: number;
  inFlight: number;
  stalled: number;
  deadLetter: number;
  accepted: number;
  total: number;
}

interface NotificationRow {
  id: string;
  state: NotificationDeliveryState;
  attempts: number;
  total_attempts: number;
  retry_cycle: number;
  next_attempt_at: number;
  lease_expires_at: number | null;
  last_error: string | null;
}

export function getNotificationForInquiry(inquiryId: string, now = Date.now()): NotificationDetails | null {
  const row = getDatabase().prepare("SELECT id,state,attempts,total_attempts,retry_cycle,next_attempt_at,lease_expires_at,last_error FROM notification_outbox WHERE inquiry_id=? ORDER BY created_at DESC,id DESC LIMIT 1").get(inquiryId) as NotificationRow | undefined;
  if (!row) return null;
  const stalled = row.state === "sending" && (row.lease_expires_at ?? row.next_attempt_at) <= now;
  const exhausted = row.state === "dead-letter" || (row.state !== "sent" && row.attempts >= MAX_NOTIFICATION_ATTEMPTS && (row.state !== "sending" || stalled));
  const retries = getDatabase().prepare("SELECT COUNT(*) AS count FROM notification_retry_requests WHERE notification_id=? AND created_at>?").get(row.id,now-NOTIFICATION_RETRY_WINDOW_MS) as {count:number};
  return {
    id: row.id,
    state: row.state,
    attempts: row.attempts,
    totalAttempts: row.total_attempts,
    retryCycle: row.retry_cycle,
    maxAttempts: MAX_NOTIFICATION_ATTEMPTS,
    retryable: (row.state === "failed" || row.state === "dead-letter" || stalled) && retries.count < MAX_MANUAL_NOTIFICATION_RETRIES,
    exhausted,
    stalled,
    nextAttemptAt: row.state === "pending" || row.state === "failed" ? row.next_attempt_at : null,
    leaseExpiresAt: row.state === "sending" ? row.lease_expires_at ?? row.next_attempt_at : null,
    lastError: row.last_error,
  };
}

export function getNotificationQueueStats(now = Date.now()): NotificationQueueStats {
  const row = getDatabase().prepare(`SELECT
    COALESCE(SUM(CASE WHEN state IN ('pending','failed') AND attempts<? THEN 1 ELSE 0 END),0) AS queued,
    COALESCE(SUM(CASE WHEN state='sending' AND COALESCE(lease_expires_at,next_attempt_at)>? THEN 1 ELSE 0 END),0) AS inFlight,
    COALESCE(SUM(CASE WHEN state='sending' AND COALESCE(lease_expires_at,next_attempt_at)<=? THEN 1 ELSE 0 END),0) AS stalled,
    COALESCE(SUM(CASE WHEN state='dead-letter' OR (state IN ('pending','failed') AND attempts>=?) THEN 1 ELSE 0 END),0) AS deadLetter,
    COALESCE(SUM(CASE WHEN state='sent' THEN 1 ELSE 0 END),0) AS accepted,
    COUNT(*) AS total FROM notification_outbox`).get(MAX_NOTIFICATION_ATTEMPTS,now,now,MAX_NOTIFICATION_ATTEMPTS)!;
  return {queued:Number(row.queued),inFlight:Number(row.inFlight),stalled:Number(row.stalled),deadLetter:Number(row.deadLetter),accepted:Number(row.accepted),total:Number(row.total)};
}
