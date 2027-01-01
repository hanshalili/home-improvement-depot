import { randomUUID } from "node:crypto";
import type { Database } from "./db";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";
import { getNotificationForInquiry, getNotificationQueueStats, MAX_NOTIFICATION_ATTEMPTS, MAX_MANUAL_NOTIFICATION_RETRIES, NOTIFICATION_RETRY_WINDOW_MS, type NotificationDetails, type NotificationQueueStats } from "./notification-state";
import { notificationsConfigured, notificationFailureDiagnostic, sendCustomerConfirmation, sendStaffAlert } from "./notification-transport";
import { decryptPrivateData } from "./privacy";
import type { QuoteOrder } from "../quote";
import { calendarDay, storeDay, storeTime } from "../store-settings";

const LEASE_MS = 10 * 60 * 1000;

export interface DeliverySummary {
  configured: boolean;
  /** Provider accepted the message; this does not assert inbox delivery. */
  sent: number;
  failed: number;
  pending: number;
  recovered: number;
  staleCompletions: number;
  attentionRequired: boolean;
  queue: NotificationQueueStats;
}

/** Staff alerts and customer confirmations wait in separate tables and are delivered the same way. */
const QUEUES = ["notification_outbox","customer_outbox"] as const;
type Queue = typeof QUEUES[number];
interface ClaimedNotification { id:string; inquiry_id:string; attempts:number; claimToken:string }
export interface OutboxOptions { now?:()=>number; fetch?:typeof globalThis.fetch; batchSize?:number }

/** Convert expired leases to retryable failures or visible, terminal dead letters. */
function recoverExpiredClaims(db: Database, now: number, queue: Queue = "notification_outbox"): number {
  const stale = db.prepare(`UPDATE ${queue}
    SET state=CASE WHEN attempts>=? THEN 'dead-letter' ELSE 'failed' END,
        next_attempt_at=?,lease_token=NULL,lease_expires_at=NULL,
        last_error=CASE WHEN attempts>=? THEN 'The final delivery attempt expired. An owner must review and retry.' ELSE 'A delivery worker stopped before completion. Retrying safely.' END
    WHERE state='sending' AND COALESCE(lease_expires_at,next_attempt_at)<=?`).run(MAX_NOTIFICATION_ATTEMPTS,now,MAX_NOTIFICATION_ATTEMPTS,now);
  const exhausted = db.prepare(`UPDATE ${queue}
    SET state='dead-letter',lease_token=NULL,lease_expires_at=NULL,
        last_error='Automatic delivery attempts exhausted. An owner must review and retry.'
    WHERE state IN ('pending','failed') AND attempts>=?`).run(MAX_NOTIFICATION_ATTEMPTS);
  return Number(stale.changes) + Number(exhausted.changes);
}

function claimNext(queue: Queue, now: number): ClaimedNotification | null {
  return transaction((db) => {
    recoverExpiredClaims(db,now,queue);
    const candidate = db.prepare(`SELECT id,inquiry_id,attempts FROM ${queue}
      WHERE state IN ('pending','failed') AND attempts<? AND next_attempt_at<=?
      ORDER BY created_at,id LIMIT 1`).get(MAX_NOTIFICATION_ATTEMPTS,now) as Omit<ClaimedNotification,"claimToken"> | undefined;
    if (!candidate) return null;
    const claimToken = randomUUID();
    db.prepare(`UPDATE ${queue} SET state='sending',attempts=attempts+1,total_attempts=total_attempts+1,
      next_attempt_at=?,lease_token=?,lease_expires_at=? WHERE id=?`).run(now+LEASE_MS,claimToken,now+LEASE_MS,candidate.id);
    return {...candidate,attempts:candidate.attempts+1,claimToken};
  });
}

export async function processNotificationOutbox(options: OutboxOptions = {}): Promise<DeliverySummary> {
  const clock = options.now || Date.now;
  const send = options.fetch || globalThis.fetch;
  const db = getDatabase();
  const recovered = transaction((connection) => QUEUES.reduce((sum,queue) => sum+recoverExpiredClaims(connection,clock(),queue),0));
  const configured = notificationsConfigured();
  let sent = 0, failed = 0, staleCompletions = 0;
  const batchSize = Math.max(1,Math.min(20,Math.trunc(options.batchSize || 20)));

  if (configured) for (const queue of QUEUES) for (let index=0; index<batchSize; index++) {
    const row = claimNext(queue,clock());
    if (!row) break;
    try {
      const inquiry = db.prepare("SELECT reference,type,encrypted_payload,created_at FROM inquiries WHERE id=?").get(row.inquiry_id) as {reference:string;type:string;encrypted_payload:string;created_at:number} | undefined;
      if (!inquiry) throw new Error("missing-inquiry");
      const {name:customer,phone,email,order,quantities,promise,preferredDate} = decryptPrivateData<{name:string;phone?:string;email:string;order?:QuoteOrder;quantities?:Record<string,number>;promise?:{dueAt:number};preferredDate?:string}>(inquiry.encrypted_payload);
      const chosen = db.prepare("SELECT product_id AS id,product_name AS name FROM inquiry_items WHERE inquiry_id=? ORDER BY rowid").all(row.inquiry_id) as {id:string;name:string}[];
      const products = chosen.map(({name}) => name);
      const items = chosen.map(({id,name}) => (quantities?.[id] ?? 1) > 1 ? `${quantities![id]} x ${name}` : name);
      const files = Number(db.prepare("SELECT COUNT(*) AS count FROM request_files WHERE inquiry_id=?").get(row.inquiry_id)!.count);
      if (files) for (const names of [products,items]) names.push(`${files} attached ${files === 1 ? "file" : "files"}`);
      const notice = {products,id:row.id,reference:inquiry.reference,type:inquiry.type,order};
      if (queue === "customer_outbox") await sendCustomerConfirmation({...notice,to:email},send);
      else await sendStaffAlert({...notice,items,received:storeTime(inquiry.created_at),dueBy:promise && storeDay(promise.dueAt),asked:preferredDate && calendarDay(preferredDate),contact:{name:customer,phone}},send);
      // The provider key survives retries. Only this unexpired claim may publish a result.
      const completed = db.prepare(`UPDATE ${queue} SET state='sent',sent_at=?,last_error=NULL,
        lease_token=NULL,lease_expires_at=NULL WHERE id=? AND state='sending' AND lease_token=? AND lease_expires_at>?`).run(clock(),row.id,row.claimToken,clock());
      if (completed.changes === 1) sent++;
      else staleCompletions++;
    } catch (error) {
      const now = clock();
      const exhausted = row.attempts >= MAX_NOTIFICATION_ATTEMPTS;
      const completed = db.prepare(`UPDATE ${queue} SET state=?,next_attempt_at=?,last_error=?,
        lease_token=NULL,lease_expires_at=NULL WHERE id=? AND state='sending' AND lease_token=? AND lease_expires_at>?`).run(
        exhausted ? "dead-letter" : "failed",now+Math.min(NOTIFICATION_RETRY_WINDOW_MS,60_000*2**(row.attempts-1)),
        exhausted ? `${notificationFailureDiagnostic(error)} Automatic delivery attempts exhausted. An owner must review and retry.` : `${notificationFailureDiagnostic(error)} Another attempt is scheduled.`,
        row.id,row.claimToken,now,
      );
      if (completed.changes === 1) failed++;
      else staleCompletions++;
    }
  }

  const queue = getNotificationQueueStats(clock());
  return {configured,sent,failed,recovered,staleCompletions,queue,pending:queue.queued+queue.inFlight+queue.stalled,attentionRequired:queue.deadLetter>0 || queue.stalled>0};
}

export function retryNotification(inquiryId: string, ownerId: string, idempotencyKey: string, now = Date.now()): {message:string;notification:NotificationDetails;replayed:boolean} {
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) throw new ApiError(400,"A valid Idempotency-Key is required for notification retry.");
  return transaction((db) => {
    const row = db.prepare("SELECT id,inquiry_id,state FROM notification_outbox WHERE inquiry_id=? ORDER BY created_at DESC,id DESC LIMIT 1").get(inquiryId) as {id:string;inquiry_id:string;state:string} | undefined;
    if (!row) throw new ApiError(404,"That inquiry notification was not found.");
    const previous = db.prepare("SELECT notification_id,owner_id FROM notification_retry_requests WHERE key=?").get(idempotencyKey) as {notification_id:string;owner_id:string} | undefined;
    if (previous) {
      if (previous.notification_id !== row.id || previous.owner_id !== ownerId) throw new ApiError(409,"This retry key was already used for another operation.");
      return {message:"This retry request was already recorded.",notification:getNotificationForInquiry(inquiryId,now)!,replayed:true};
    }
    recoverExpiredClaims(db,now);
    const details = getNotificationForInquiry(inquiryId,now)!;
    if (details.state !== "failed" && details.state !== "dead-letter") throw new ApiError(409,details.state === "sent" ? "This notification has already been accepted by the email provider." : "This notification is already queued or being processed.");
    const recent = db.prepare("SELECT COUNT(*) AS count FROM notification_retry_requests WHERE notification_id=? AND created_at>?").get(row.id,now-NOTIFICATION_RETRY_WINDOW_MS) as {count:number};
    if (recent.count >= MAX_MANUAL_NOTIFICATION_RETRIES) throw new ApiError(429,"This notification has reached its manual retry limit. Wait an hour before trying again.");
    db.prepare(`UPDATE notification_outbox SET state='pending',attempts=0,retry_cycle=retry_cycle+1,
      next_attempt_at=?,lease_token=NULL,lease_expires_at=NULL,last_error=NULL,sent_at=NULL WHERE id=?`).run(now,row.id);
    const updated = getNotificationForInquiry(inquiryId,now)!;
    db.prepare("INSERT INTO notification_retry_requests(key,notification_id,owner_id,retry_cycle,created_at) VALUES(?,?,?,?,?)").run(idempotencyKey,row.id,ownerId,updated.retryCycle,now);
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(),ownerId,"notification.retry",inquiryId,JSON.stringify({notificationId:row.id,retryCycle:updated.retryCycle}),now);
    return {message:"Staff notification queued for another bounded delivery cycle.",notification:updated,replayed:false};
  });
}
