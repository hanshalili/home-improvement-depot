import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { upsertOwner } from "../../lib/server/auth";
import { issueVisitorToken, visitorId, VISITOR_COOKIE, VISITOR_MAX_AGE_SECONDS } from "../../lib/server/visitor";
import { consumeRateLimit, consumeRequestLimits, networkBucket, requestBucket } from "../../lib/server/security";
import { runtimeConfiguration } from "../../lib/server/runtime-config";
import { POST as inquire } from "../../app/api/inquiries/route";
import { POST as login } from "../../app/api/admin/login/route";
import { GET as health } from "../../app/api/health/route";
import { proxy } from "../../proxy";

let temporary = "";
const origin = "http://127.0.0.1:3000";
const password = randomBytes(24).toString("base64url");
const input = { name: "Isolated Customer", email: "customer@example.test", message: "Please help plan an isolated test project.", type: "quote", productIds: [], consent: true };

function publicRequest(path: string, body: unknown, token: string | null = issueVisitorToken(), extra: Record<string, string> = {}) {
  return new Request(`${origin}${path}`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "Idempotency-Key": randomUUID(), ...(token ? { Cookie: `${VISITOR_COOKIE}=${token}` } : {}), ...extra },
    body: JSON.stringify(body),
  });
}

before(() => {
  temporary = mkdtempSync(join(tmpdir(), "hidepot-rate-tests-"));
  process.env.DATABASE_PATH = join(temporary, "rate.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.CATALOG_PATH = join(temporary, "catalog.json");
  process.env.APP_ORIGIN = origin;
  writeFileSync(process.env.CATALOG_PATH, JSON.stringify({ categories: [], products: [], sourceSite: "https://www.hidepot.net", collectedAt: new Date().toISOString() }));
  upsertOwner("owner@example.test", password);
});
beforeEach(() => {
  process.env.APP_ORIGIN = origin;
  process.env.TRUST_PROXY = "false";
  delete process.env.TRUSTED_IP_HEADER;
  getDatabase().prepare("DELETE FROM rate_limits").run();
});
after(() => { closeDatabases(); rmSync(temporary, { recursive: true, force: true }); });

test("one customer exhausting an inquiry allowance does not block another customer", async () => {
  const first = issueVisitorToken();
  const second = issueVisitorToken();
  for (let index = 0; index < 12; index++) assert.equal((await inquire(publicRequest("/api/inquiries", input, first))).status, 201);
  assert.equal((await inquire(publicRequest("/api/inquiries", input, first))).status, 429);
  assert.equal((await inquire(publicRequest("/api/inquiries", input, second))).status, 201);
});

test("missing, forged, and expired visitor cookies fail before creating a request", async () => {
  const original = issueVisitorToken();
  const parts = original.split(".");
  parts[3] = (parts[3].startsWith("A") ? "B" : "A") + parts[3].slice(1);
  const forged = parts.join(".");
  const expired = issueVisitorToken(Date.now() - (VISITOR_MAX_AGE_SECONDS + 1) * 1000);
  const before = getDatabase().prepare("SELECT COUNT(*) AS n FROM inquiries").get()!.n;
  for (const token of [null, forged, expired]) {
    const response = await inquire(publicRequest("/api/inquiries", input, token));
    assert.equal(response.status, 428);
    assert.match((await response.json()).error, /refresh/i);
  }
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM inquiries").get()!.n, before);
});

test("visitor credentials expire and reject future timestamps", () => {
  const now = Date.now();
  assert.ok(visitorId(issueVisitorToken(now), now));
  assert.equal(visitorId(issueVisitorToken(now + 120_000), now), null);
  assert.equal(visitorId(issueVisitorToken(now), now + VISITOR_MAX_AGE_SECONDS * 1000), null);
});

test("visitor credential parser rejects noncanonical base64url signature text", () => {
  const token = issueVisitorToken();
  const parts = token.split(".");
  const signature = parts[3];
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const alternative = signature.slice(0, -1) + alphabet[alphabet.indexOf(signature.at(-1)!) + 1];
  assert.deepEqual(Buffer.from(alternative, "base64url"), Buffer.from(signature, "base64url"));
  parts[3] = alternative;
  assert.equal(visitorId(parts.join(".")), null);
});

test("per-visitor allowance survives a database reconnect without becoming global", () => {
  const token = issueVisitorToken();
  const request = publicRequest("/api/inquiries", input, token);
  const bucket = requestBucket(request, "persistence");
  consumeRateLimit(bucket, 1, 60_000);
  closeDatabases();
  assert.throws(() => consumeRateLimit(requestBucket(request, "persistence"), 1, 60_000), { status: 429 });
  consumeRateLimit(requestBucket(publicRequest("/api/inquiries", input), "persistence"), 1, 60_000);
});

test("untrusted forwarding headers neither determine identity nor bypass a visitor limit", () => {
  const token = issueVisitorToken();
  const first = publicRequest("/api/inquiries", input, token, { "x-real-ip": "192.0.2.1", "x-forwarded-for": "192.0.2.1" });
  const second = publicRequest("/api/inquiries", input, token, { "x-real-ip": "192.0.2.2", "x-forwarded-for": "192.0.2.2" });
  assert.equal(networkBucket(first, "inquiry"), null);
  assert.equal(requestBucket(first, "inquiry"), requestBucket(second, "inquiry"));
  for (let index = 0; index < 12; index++) consumeRequestLimits(first, "inquiry");
  assert.throws(() => consumeRequestLimits(second, "inquiry"), { status: 429 });
});

test("trusted network budget prevents cookie cycling while preserving another network", () => {
  process.env.TRUST_PROXY = "true";
  process.env.TRUSTED_IP_HEADER = "x-real-ip";
  const first = publicRequest("/api/inquiries", input, issueVisitorToken(), { "x-real-ip": "198.51.100.1" });
  const network = networkBucket(first, "inquiry")!;
  for (let index = 0; index < 120; index++) consumeRateLimit(network, 120, 900_000);
  const newCookie = publicRequest("/api/inquiries", input, issueVisitorToken(), { "x-real-ip": "198.51.100.1" });
  assert.throws(() => consumeRequestLimits(newCookie, "inquiry"), { status: 429 });
  consumeRequestLimits(publicRequest("/api/inquiries", input, issueVisitorToken(), { "x-real-ip": "198.51.100.2" }), "inquiry");
});

test("configured proxy header must contain one valid IP and never falls back to an untrusted header", () => {
  process.env.TRUST_PROXY = "true";
  process.env.TRUSTED_IP_HEADER = "x-real-ip";
  const invalidHeaders: Record<string, string>[] = [{}, { "x-real-ip": "unknown" }, { "x-real-ip": "192.0.2.1, 192.0.2.2" }, { "x-forwarded-for": "192.0.2.1" }];
  for (const extra of invalidHeaders) {
    assert.throws(() => networkBucket(publicRequest("/api/inquiries", input, issueVisitorToken(), extra), "inquiry"), { status: 503 });
  }
});

test("public production configuration requires HTTPS, encryption key, and an explicit trusted proxy header", () => {
  const production = { NODE_ENV: "production", APP_ORIGIN: "https://showroom.example", DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex") };
  assert.throws(() => runtimeConfiguration(production), /TRUST_PROXY/);
  assert.throws(() => runtimeConfiguration({ ...production, TRUST_PROXY: "true" }), /TRUSTED_IP_HEADER/);
  assert.throws(() => runtimeConfiguration({ ...production, TRUST_PROXY: "true", TRUSTED_IP_HEADER: "host" }), /TRUSTED_IP_HEADER/);
  assert.throws(() => runtimeConfiguration({ ...production, APP_ORIGIN: "http://showroom.example", TRUST_PROXY: "true", TRUSTED_IP_HEADER: "x-real-ip" }), /HTTPS/);
  assert.throws(() => runtimeConfiguration({ ...production, DATA_ENCRYPTION_KEY: "", TRUST_PROXY: "true", TRUSTED_IP_HEADER: "x-real-ip" }), /DATA_ENCRYPTION_KEY/);
  assert.equal(runtimeConfiguration({ ...production, TRUST_PROXY: "true", TRUSTED_IP_HEADER: "x-real-ip" }).origin, production.APP_ORIGIN);
  assert.equal(runtimeConfiguration({ ...production, APP_ORIGIN: origin }).loopback, true);
  assert.throws(() => runtimeConfiguration({ ...production, APP_ORIGIN: "https://user:password@showroom.example" }), /only an HTTP/);
});

test("health readiness rejects incomplete public proxy configuration", () => {
  const previous = process.env.NODE_ENV;
  try {
    Object.assign(process.env, { NODE_ENV: "production" });
    process.env.APP_ORIGIN = "https://showroom.example";
    assert.equal(health().status, 503);
    process.env.APP_ORIGIN = origin;
    assert.equal(health().status, 200);
  } finally { if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV"); else Object.assign(process.env, { NODE_ENV: previous }); }
});

test("failed sign-ins for one visitor do not lock out another owner's browser", async () => {
  const token = issueVisitorToken();
  for (let index = 0; index < 8; index++) assert.equal((await login(publicRequest("/api/admin/login", { email: "unknown@example.test", password: "incorrect" }, token))).status, 401);
  assert.equal((await login(publicRequest("/api/admin/login", { email: "unknown@example.test", password: "incorrect" }, token))).status, 429);
  assert.equal((await login(publicRequest("/api/admin/login", { email: "owner@example.test", password }, issueVisitorToken()))).status, 200);
});

test("account-aware sign-in limit survives visitor-cookie rotation without blocking another account", async () => {
  for (let index = 0; index < 40; index++) assert.equal((await login(publicRequest("/api/admin/login", { email: "Target@Example.Test", password: "incorrect" }))).status, 401);
  assert.equal((await login(publicRequest("/api/admin/login", { email: "target@example.test", password: "incorrect" }))).status, 429);
  assert.equal((await login(publicRequest("/api/admin/login", { email: "owner@example.test", password }))).status, 200);
});

test("rate window resets at its exact boundary", () => {
  const now = Date.now();
  consumeRateLimit("boundary-check", 1, 1000, now);
  assert.throws(() => consumeRateLimit("boundary-check", 1, 1000, now + 999), { status: 429 });
  consumeRateLimit("boundary-check", 1, 1000, now + 1000);
});

test("document proxy issues a signed private visitor cookie and preserves an existing valid identity", () => {
  const first = proxy(new NextRequest(origin));
  const cookie = first.cookies.get(VISITOR_COOKIE);
  assert.ok(cookie && visitorId(cookie.value));
  assert.match(first.headers.get("set-cookie") || "", /HttpOnly/i);
  assert.match(first.headers.get("set-cookie") || "", /SameSite=lax/i);
  assert.match(first.headers.get("cache-control") || "", /no-store/);
  const next = proxy(new NextRequest(origin, { headers: { Cookie: `${VISITOR_COOKIE}=${cookie.value}` } }));
  assert.equal(next.cookies.get(VISITOR_COOKIE), undefined);
  assert.match(next.headers.get("content-security-policy") || "", /nonce-/);
  const api = proxy(new NextRequest(`${origin}/api/inquiries`, { method: "POST" }));
  assert.equal(api.cookies.get(VISITOR_COOKIE), undefined);
});
