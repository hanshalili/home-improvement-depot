import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { getDatabase, closeDatabases } from "../../lib/server/db";
import { encryptPrivateData } from "../../lib/server/privacy";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { ApiError } from "../../lib/server/errors";
import { getInquiryOverview, queryInquiries, validateInquiryQuery } from "../../lib/server/inquiries";
import { GET as getPage, POST as searchPage } from "../../app/api/admin/inquiries/route";
import { GET as getDetail } from "../../app/api/admin/inquiries/[id]/route";

const origin = "http://127.0.0.1:3000";
const total = 326;
const oldestId = "10000000-0000-4000-8000-000000000000";
const expectedIds: string[] = [];
let folder = "";
let cookie = "";
const originalEnvironment = Object.fromEntries(["DATABASE_PATH", "DATA_ENCRYPTION_KEY", "APP_ORIGIN"].map((name) => [name, process.env[name]]));

function request(query = "", body?: unknown, authorized = true) {
  return new Request(`${origin}/api/admin/inquiries${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(authorized ? { Cookie: cookie } : {}), Origin: origin, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

before(() => {
  folder = mkdtempSync(join(tmpdir(), "hidepot-pagination-"));
  process.env.DATABASE_PATH = join(folder, "test.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.APP_ORIGIN = origin;
  const db = getDatabase();
  const insert = db.prepare("INSERT INTO inquiries(id,reference,type,status,encrypted_payload,created_at,updated_at) VALUES(?,?,?,?,?,?,?)");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (let index = 0; index < total; index++) {
      const id = `10000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
      expectedIds.push(id);
      const status = index === 0 ? "new" : index === 1 ? "contacted" : index === 2 ? "in-progress" : index === 3 ? "archived" : "completed";
      const createdAt = index === 0 ? 1000 : 2000 + Math.floor(index / 4);
      const privateData = encryptPrivateData({ name: index === 0 ? "Older Unresolved Homeowner" : `Fixture ${index}`, email: index === 0 ? "older@example.test" : `fixture-${index}@example.test`, message: "Pagination regression fixture.", consentAt: "2026-12-27T00:00:00.000Z" });
      insert.run(id, `HID-TEST-${index.toString().padStart(8, "0")}`, index === 0 || index === 3 ? "appointment" : "quote", status, privateData, createdAt, createdAt);
    }
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
  db.prepare("INSERT INTO notification_outbox(id,inquiry_id,state,attempts,total_attempts,next_attempt_at,created_at) VALUES(?,?,'dead-letter',5,5,0,1000)").run(randomUUID(), oldestId);
  const owner = upsertOwner("pagination-owner@example.test", randomBytes(24).toString("base64url"));
  cookie = `${SESSION_COOKIE}=${createSession(owner.id)}`;
});

after(() => {
  closeDatabases();
  for (const [name, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  rmSync(folder, { recursive: true, force: true });
});

test("all saved requests remain reachable past 300 records with bounded pages", () => {
  const found: string[] = [];
  const first = queryInquiries();
  assert.equal(first.pagination.totalItems, total);
  assert.equal(first.inquiries.length, 25);
  assert.equal(first.pagination.totalPages, 14);
  for (let page = 1; page <= first.pagination.totalPages; page++) {
    const result = queryInquiries({ page });
    assert.ok(result.inquiries.length <= 25);
    found.push(...result.inquiries.map((item) => item.id));
    assert.equal(result.pagination.hasPrevious, page > 1);
    assert.equal(result.pagination.hasNext, page < first.pagination.totalPages);
  }
  assert.equal(found.length, total);
  assert.equal(new Set(found).size, total);
  assert.deepEqual(found, [...expectedIds].reverse());
  assert.equal(found.at(-1), oldestId);
});

test("encrypted contact searches and status filters include the oldest unresolved lead", () => {
  const name = queryInquiries({ q: "  unresolved homeowner  " });
  assert.equal(name.pagination.totalItems, 1);
  assert.equal(name.inquiries[0].id, oldestId);
  const email = queryInquiries({ q: "OLDER@EXAMPLE.TEST", status: "new" });
  assert.equal(email.inquiries[0].id, oldestId);
  const reference = queryInquiries({ q: "HID-TEST-00000000" });
  assert.equal(reference.inquiries[0].id, oldestId);
  assert.equal(queryInquiries({ q: "older@example.test", status: "completed" }).pagination.totalItems, 0);
});

test("overview counts cover the complete database regardless of page and search", () => {
  const expected = { total, new: 1, open: 2, designRequests: 1 };
  assert.deepEqual(getInquiryOverview(), expected);
  assert.deepEqual(queryInquiries({ page: 14 }).stats, expected);
  assert.deepEqual(queryInquiries({ q: "no-matching-contact" }).stats, expected);
});

test("equal timestamps use a stable ID tie-break without repeated or missing requests", () => {
  const first = queryInquiries({ page: 1, pageSize: 3 });
  const second = queryInquiries({ page: 2, pageSize: 3 });
  assert.deepEqual(first.inquiries.map((item) => item.id), [...expectedIds].reverse().slice(0, 3));
  assert.deepEqual(second.inquiries.map((item) => item.id), [...expectedIds].reverse().slice(3, 6));
  assert.equal(new Set([...first.inquiries, ...second.inquiries].map((item) => item.id)).size, 6);
});

test("out-of-range pages clamp safely and empty searches return a coherent first page", () => {
  const last = queryInquiries({ page: 9999 });
  assert.equal(last.pagination.page, 14);
  assert.equal(last.inquiries.at(-1)?.id, oldestId);
  const searchedLast = queryInquiries({ q: "fixture", pageSize: 100, page: 9999 });
  assert.equal(searchedLast.pagination.page, 4);
  assert.equal(searchedLast.inquiries.length, 25);
  const empty = queryInquiries({ q: "no matching request", page: 9999 });
  assert.equal(empty.pagination.page, 1);
  assert.equal(empty.pagination.totalPages, 1);
  assert.equal(empty.pagination.totalItems, 0);
  assert.deepEqual(empty.inquiries, []);
});

test("queue-attention filtering finds an exhausted alert attached to an older lead", () => {
  const result = queryInquiries({ delivery: "needs-attention" });
  assert.equal(result.pagination.totalItems, 1);
  assert.equal(result.inquiries[0].id, oldestId);
  assert.equal(result.notifications.deadLetter, 1);
  assert.equal(result.inquiries[0].notification?.exhausted, true);
});

test("pagination validates sizes, bounds, statuses, contact-search length, and unknown fields", () => {
  for (const invalid of [{ page: 0 }, { page: "bad" }, { page: 1.5 }, { page: 1_000_001 }, { pageSize: 0 }, { pageSize: 101 }, { status: "unknown" }, { delivery: "unknown" }, { q: "a".repeat(201) }, { unexpected: true }]) {
    assert.throws(() => validateInquiryQuery(invalid), (error) => error instanceof ApiError && error.status === 422);
  }
});

test("owner list and private search APIs enforce auth, same-origin, and safe response contracts", async () => {
  assert.equal((await getPage(request("?page=14", undefined, false))).status, 401);
  assert.equal((await searchPage(request("", { q: "older@example.test" }, false))).status, 401);
  const first = await getPage(request("?page=14&pageSize=25"));
  assert.equal(first.status, 200);
  assert.match(first.headers.get("cache-control") || "", /private, no-store/);
  const body = await first.json();
  assert.equal(body.inquiries.at(-1).id, oldestId);
  assert.equal(body.stats.total, total);
  const searched = await searchPage(request("", { q: "older@example.test", status: "new" }));
  assert.equal(searched.status, 200);
  assert.equal((await searched.json()).inquiries[0].id, oldestId);
  assert.equal((await getPage(request("?page=-1"))).status, 422);
  assert.equal((await getPage(request("?q=older@example.test"))).status, 422);
  const foreign = new Request(`${origin}/api/admin/inquiries`, { method: "POST", headers: { Cookie: cookie, Origin: "https://other.example", "Content-Type": "application/json" }, body: "{}" });
  assert.equal((await searchPage(foreign)).status, 403);
});

test("authenticated detail reads retrieve an old request independently of the current page", async () => {
  const context = { params: Promise.resolve({ id: oldestId }) };
  assert.equal((await getDetail(request("", undefined, false), context)).status, 401);
  const response = await getDetail(request(), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).inquiry.id, oldestId);
  assert.match(response.headers.get("cache-control") || "", /private, no-store/);
  assert.equal((await getDetail(request(), { params: Promise.resolve({ id: "invalid" }) })).status, 422);
  assert.equal((await getDetail(request(), { params: Promise.resolve({ id: randomUUID() }) })).status, 404);
});
