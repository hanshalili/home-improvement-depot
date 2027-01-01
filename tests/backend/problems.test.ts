import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { getDatabase, closeDatabases } from "../../lib/server/db";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { ApiError, errorResponse } from "../../lib/server/errors";
import { ALERT_GAP_MS, listProblems, placeOf, problemAlertDue, recordPageError, recordReport, sendProblemAlerts, watchRequest } from "../../lib/server/problems";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { expectedStatus, ownSpot, sendForm } from "../../lib/problem-report";
import { POST as report } from "../../app/api/problems/route";
import { DELETE as clear } from "../../app/api/admin/problems/route";

let directory = "";
let ownerId = "";
const origin = "http://127.0.0.1:3000";
const SECRETS = ["maria@example.test", "760-555-0142", "Maria", "9f8e7d6c5b4a"];
const stored = () => JSON.stringify(getDatabase().prepare("SELECT * FROM site_problems").all());

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-problems-"));
  process.env.DATABASE_PATH = join(directory, "test.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.APP_ORIGIN = origin;
  ownerId = upsertOwner("problems@example.test", randomBytes(24).toString("base64url")).id;
});
beforeEach(() => {
  getDatabase().exec("DELETE FROM site_problems; DELETE FROM rate_limits");
  process.env.RESEND_API_KEY = "synthetic-not-a-real-key";
  process.env.NOTIFICATION_FROM = "from@example.test";
  process.env.NOTIFICATION_EMAIL = "staff@example.test";
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

const send = (body: unknown, headers: Record<string, string> = {}) => report(new Request(`${origin}/api/problems`, {
  method: "POST", headers: { Origin: origin, "Content-Type": "application/json", Cookie: `${VISITOR_COOKIE}=${issueVisitorToken()}`, ...headers }, body: JSON.stringify(body),
}));

test("a failed form is recorded once with a count, and nothing about the customer is stored", async () => {
  const request = () => new Request(`${origin}/api/quotes?email=${SECRETS[0]}`, { method: "POST" });
  for (let turn = 0; turn < 2; turn++) {
    const response = await watchRequest(request(), async () => errorResponse(new TypeError(`${SECRETS.join(" ")}\n    at Maria.js:1:1`)));
    assert.equal(response.status, 500);
  }
  const [problem, ...others] = listProblems();
  assert.equal(others.length, 0);
  assert.equal(problem.title, "Quote request form");
  assert.equal(problem.count, 2);
  assert.match(problem.detail, /^\/api\/quotes · 500 · TypeError · problems\.test\.ts:\d+:\d+$/);
  for (const secret of SECRETS) assert.ok(!stored().includes(secret), secret);
});

test("everyday refusals and the uptime check are not problems", async () => {
  await watchRequest(new Request(`${origin}/api/quotes`), async () => errorResponse(new ApiError(422, "Enter your name.")));
  await watchRequest(new Request(`${origin}/api/health`), async () => new Response(null, { status: 503 }));
  assert.deepEqual(listProblems(), []);
});

test("a request that crashes completely is recorded and still fails", async () => {
  await assert.rejects(watchRequest(new Request(`${origin}/cart`), () => Promise.reject(new RangeError("Maria"))), RangeError);
  assert.match(listProblems()[0].detail, /^\/cart · RangeError/);
});

test("private links and unknown words are removed from addresses", () => {
  assert.equal(placeOf("/pay/9f8e7d6c5b4a?x=Maria#y"), "/pay/…");
  assert.equal(placeOf("/products/blue-shaker"), "/products/…");
  assert.equal(placeOf("/maria@example.test"), "/…");
  assert.equal(placeOf("/"), "/");
  recordPageError(new Error("Maria"), "/pay/9f8e7d6c5b4a");
  for (const secret of SECRETS) assert.ok(!stored().includes(secret));
});

test("a browser report keeps fixed values only", async () => {
  assert.equal((await send({ kind: "crash", place: "/pay/9f8e7d6c5b4a", error: "Maria", spot: "page-1a2b.js:1:200" })).status, 204);
  assert.equal(listProblems()[0].detail, "/pay/… · Error · page-1a2b.js:1:200");
  assert.equal((await send({ kind: "form", place: "/api/quotes", status: 403 })).status, 204);
  assert.equal((await send({ kind: "form", place: "/api/quotes", message: "Maria" })).status, 422);
  assert.equal((await send({ kind: "crash", place: "/", spot: "Maria called" })).status, 422);
  assert.equal((await send({ kind: "server", place: "/" })).status, 422);
  assert.equal((await send({ kind: "form", place: "/" }, { Origin: "https://elsewhere.test" })).status, 403);
  assert.equal(listProblems().length, 2);
  for (const secret of SECRETS) assert.ok(!stored().includes(secret));
});

test("one visitor cannot flood the list, and the list stays short", async () => {
  const Cookie = `${VISITOR_COOKIE}=${issueVisitorToken()}`;
  const answers = [];
  for (let turn = 0; turn < 21; turn++) answers.push((await send({ kind: "form", place: "/cart" }, { Cookie })).status);
  assert.deepEqual([answers[19], answers[20]], [204, 429]);
  const now = Date.now();
  for (let line = 0; line < 230; line++) recordReport({ kind: "crash", place: "/", spot: `a.js:${line}:1` }, now + line);
  assert.equal(Number(getDatabase().prepare("SELECT COUNT(*) AS n FROM site_problems").get()!.n), 200);
  recordReport({ kind: "form", place: "/cart" }, now + 31 * 24 * 60 * 60 * 1000);
  assert.equal(Number(getDatabase().prepare("SELECT COUNT(*) AS n FROM site_problems").get()!.n), 1, "old problems are removed");
});

test("each problem is emailed once, at most one email an hour, and a failed email is tried again", async () => {
  const mails: { subject: string; text: string }[] = [];
  let status = 500;
  const mail = (async (_url: string, init: RequestInit) => { mails.push(JSON.parse(String(init.body))); return new Response("{}", { status }); }) as typeof fetch;
  const now = Date.now();
  assert.equal(problemAlertDue(now), null);
  recordReport({ kind: "form", place: "/api/quotes", status: 403 }, now);
  assert.equal(await sendProblemAlerts(now, mail), false);
  assert.equal(problemAlertDue(now), now + ALERT_GAP_MS);
  status = 200;
  recordReport({ kind: "crash", place: "/cart", error: "TypeError", spot: "a.js:1:2" }, now + 1);
  assert.equal(await sendProblemAlerts(now + 1, mail), false, "too soon");
  assert.equal(await sendProblemAlerts(now + ALERT_GAP_MS, mail), true);
  assert.equal(mails.length, 2);
  assert.equal(mails[1].subject, "WEBSITE PROBLEM: Cart page + 1 more");
  assert.match(mails[1].text, /Quote request form\nA customer pressed send/);
  recordReport({ kind: "form", place: "/api/quotes", status: 403 }, now + ALERT_GAP_MS * 3);
  assert.equal(problemAlertDue(now + ALERT_GAP_MS * 3), null, "a known problem is not emailed twice");
  delete process.env.RESEND_API_KEY;
  recordReport({ kind: "form", place: "/api/uploads", status: 400 }, now);
  assert.equal(problemAlertDue(now), null, "without email the list still works");
});

test("only the store owner can clear the list", async () => {
  recordReport({ kind: "form", place: "/cart" });
  const ask = (headers: Record<string, string>) => clear(new Request(`${origin}/api/admin/problems`, { method: "DELETE", headers: { Origin: origin, ...headers } }));
  assert.equal(ask({}).status, 401);
  assert.equal(listProblems().length, 1);
  assert.equal(ask({ Cookie: `${SESSION_COOKIE}=${createSession(ownerId)}` }).status, 200);
  assert.equal(listProblems().length, 0);
});

test("the browser reports failures a customer cannot fix, and ignores extensions", async () => {
  assert.equal(ownSpot(`TypeError: Maria\n    at x (${origin}/_next/static/page-1a.js:1:22)`, origin), "page-1a.js:1:22");
  assert.equal(ownSpot(`f@${origin}/_next/static/page-1a.js:1:22`, origin), "page-1a.js:1:22", "Safari");
  assert.equal(ownSpot(`TypeError: x\n    at chrome-extension://abc/a.js:1:2`, origin), "");
  assert.equal(ownSpot(undefined, origin), "");
  assert.equal(expectedStatus("/api/quotes", 422), true);
  assert.equal(expectedStatus("/api/quotes", 413), false);
  const original = globalThis.fetch, reports: unknown[] = [];
  let answer = () => Response.json({}, { status: 500 });
  globalThis.fetch = (async (url: string, init: RequestInit) => { if (url !== "/api/problems") return answer(); reports.push(JSON.parse(String(init.body))); return new Response(); }) as typeof fetch;
  try {
    await sendForm("/api/quotes", {});
    assert.deepEqual(reports, [], "the server already recorded this one");
    answer = () => new Response("<html>", { status: 503 });
    await sendForm("/api/quotes", {}); await sendForm("/api/quotes", {});
    answer = () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(sendForm("/api/inquiries", {}));
    assert.deepEqual(reports, [{ kind: "form", place: "/api/quotes", status: 503 }, { kind: "form", place: "/api/inquiries", status: 0 }]);
  } finally { globalThis.fetch = original; }
});

test("a form from a page that was left open for a day gets a new pass and goes out once more", async () => {
  const original = globalThis.fetch, calls: string[] = [], reports: unknown[] = [];
  let pass = false, allowed = true;
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    if (url === "/api/problems") { reports.push(JSON.parse(String(init.body))); return new Response(); }
    calls.push(`${init.method ?? "GET"} ${url}`);
    // Like the website: any page brings a pass, and a form without one is refused.
    if (!init.method) { pass = allowed; return new Response("<html>"); }
    return pass ? Response.json({ reference: "HID-1" }, { status: 201 }) : Response.json({ error: "Please refresh" }, { status: 428 });
  }) as typeof fetch;
  try {
    assert.equal((await sendForm("/api/uploads", { method: "POST", body: "{}" })).status, 201);
    assert.deepEqual(calls, ["POST /api/uploads", "GET /privacy", "POST /api/uploads"]);
    assert.deepEqual(reports, []);
    // A browser that refuses cookies never gets a pass: one more try, then the customer is told.
    pass = allowed = false; calls.length = 0;
    assert.equal((await sendForm("/api/uploads", { method: "POST", body: "{}" })).status, 428);
    assert.equal(calls.length, 3);
    assert.deepEqual(reports, [{ kind: "form", place: "/api/uploads", status: 428 }]);
  } finally { globalThis.fetch = original; }
});
