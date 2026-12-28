import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { getDatabase, closeDatabases } from "../../lib/server/db";
import { upsertOwner, createSession, SESSION_COOKIE } from "../../lib/server/auth";
import { saveInquiry } from "../../lib/server/inquiries";
import { getOperationsSnapshot, OVERDUE_NOTIFICATION_MS } from "../../lib/server/operations";
import { GET as notifications } from "../../app/api/admin/notifications/route";

let directory = "";
let ownerId = "";
const origin = "http://127.0.0.1:3000";

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-operations-"));
  process.env.DATABASE_PATH = join(directory, "test.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.CATALOG_PATH = join(directory, "catalog.json");
  process.env.APP_ORIGIN = origin;
  writeFileSync(process.env.CATALOG_PATH, JSON.stringify({ categories: [], products: [], collectedAt: new Date().toISOString(), sourceSite: "https://www.hidepot.net" }));
  ownerId = upsertOwner("operations@example.test", randomBytes(24).toString("base64url")).id;
});

beforeEach(() => {
  getDatabase().prepare("DELETE FROM inquiries").run();
  delete process.env.RESEND_API_KEY;
  delete process.env.NOTIFICATION_FROM;
  delete process.env.NOTIFICATION_EMAIL;
});

after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

function fixture() {
  return saveInquiry({ name: "Private Operations Fixture", email: "private@example.test", message: "Synthetic private project details must not leak into operational metrics.", type: "quote", productIds: [], consent: true }, randomUUID());
}

test("operational checks flag an unconfigured email service without exposing customer data", () => {
  fixture();
  const result = getOperationsSnapshot();
  assert.equal(result.status, "attention");
  assert.equal(result.emailConfigured, false);
  assert.equal(result.queue.queued, 1);
  assert.ok(result.issues.includes("email_provider_unconfigured"));
  assert.ok(!JSON.stringify(result).includes("private@example.test"));
  assert.ok(!JSON.stringify(result).includes("Private Operations Fixture"));
});

test("stalled and exhausted notifications are visible to monitoring", () => {
  const first = fixture();
  getDatabase().prepare("UPDATE notification_outbox SET state='sending',attempts=5,lease_expires_at=0 WHERE inquiry_id=?").run(first.id);
  let result = getOperationsSnapshot();
  assert.equal(result.queue.stalled, 1);
  assert.ok(result.issues.includes("notification_leases_expired"));
  getDatabase().prepare("UPDATE notification_outbox SET state='dead-letter',lease_expires_at=NULL WHERE inquiry_id=?").run(first.id);
  result = getOperationsSnapshot();
  assert.equal(result.queue.deadLetter, 1);
  assert.ok(result.issues.includes("notifications_exhausted"));
});

test("a configured service and healthy queue produce a clean operational status", () => {
  process.env.RESEND_API_KEY = "synthetic-not-a-real-key";
  process.env.NOTIFICATION_FROM = "from@example.test";
  process.env.NOTIFICATION_EMAIL = "staff@example.test";
  const result = getOperationsSnapshot();
  assert.equal(result.status, "ok");
  assert.deepEqual(result.issues, []);
});

test("monitoring detects an overdue queue even when no worker ever claimed it", () => {
  const item = fixture();
  const now = Date.now();
  getDatabase().prepare("UPDATE notification_outbox SET next_attempt_at=? WHERE inquiry_id=?").run(now - OVERDUE_NOTIFICATION_MS - 1, item.id);
  const result = getOperationsSnapshot(now);
  assert.equal(result.overdue, 1);
  assert.ok(result.issues.includes("notification_worker_overdue"));
  assert.equal(result.status, "attention");
});

test("queue diagnostics require an active owner and never permit caching", async () => {
  assert.equal(notifications(new Request(`${origin}/api/admin/notifications`)).status, 401);
  const token = createSession(ownerId);
  const response = notifications(new Request(`${origin}/api/admin/notifications`, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") || "", /private, no-store/);
  const body = await response.json();
  assert.equal(body.status, "attention");
  assert.equal(body.emailConfigured, false);
});
