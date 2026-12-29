import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ReadyNotice } from "../ready";
import { getDatabase, transaction } from "./db";
import { ApiError } from "./errors";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
const input = z.object({
  kind: z.enum(["pickup", "delivery"]),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a day.").refine((day) => new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) === day, "Choose a day."),
  from: time, to: time,
}).strict().refine(({ from, to }) => from < to, "The end time must be after the start time.");

export function getReady(inquiryId: string): ReadyNotice | null {
  const row = getDatabase().prepare("SELECT details FROM ready_notices WHERE inquiry_id=?").get(inquiryId) as { details: string } | undefined;
  return row ? JSON.parse(row.details) as ReadyNotice : null;
}

/** Saves the day and time only. Nothing is sent to the customer from here. */
export function saveReady(inquiryId: string, body: unknown, ownerId: string, now = Date.now()): void {
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new ApiError(422, `Nothing was changed. ${parsed.error.issues[0].message}`);
  // Yesterday is still allowed, because the store's day ends later than the server's.
  if (Date.parse(`${parsed.data.day}T12:00:00Z`) < now - 2 * 86_400_000) throw new ApiError(422, "Nothing was changed. Choose a day that has not passed.");
  transaction((db) => {
    if (!db.prepare("SELECT 1 FROM inquiries WHERE id=?").get(inquiryId)) throw new ApiError(404, "That inquiry was not found.");
    db.prepare("INSERT INTO ready_notices(inquiry_id,details,created_at) VALUES(?,?,?) ON CONFLICT(inquiry_id) DO UPDATE SET details=excluded.details,created_at=excluded.created_at").run(inquiryId, JSON.stringify(parsed.data), now);
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "inquiry.ready", inquiryId, JSON.stringify(parsed.data), now);
  });
}
export function clearReady(inquiryId: string, ownerId: string): void {
  transaction((db) => {
    if (!Number(db.prepare("DELETE FROM ready_notices WHERE inquiry_id=?").run(inquiryId).changes)) return;
    db.prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(), ownerId, "inquiry.ready-cleared", inquiryId, "{}", Date.now());
  });
}
