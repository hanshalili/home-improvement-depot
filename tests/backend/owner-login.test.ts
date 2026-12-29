import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { createSession, getSessionOwner, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { bootstrapOwner } from "../../lib/server/bootstrap-owner";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { POST as login } from "../../app/api/admin/login/route";
import { PATCH as changeLogin } from "../../app/api/admin/account/route";

const origin = "http://127.0.0.1:3000";
const builder = { email: "builder@example.test", password: randomBytes(24).toString("base64url") };
const store = { email: "store@example.test", password: randomBytes(24).toString("base64url") };
let temporary = "";

function request(path: string, method: string, body: unknown, session?: string, from = origin) {
  const cookie = `${VISITOR_COOKIE}=${issueVisitorToken()}${session ? `; ${SESSION_COOKIE}=${session}` : ""}`;
  return new Request(`${origin}${path}`, { method, headers: { Origin: from, "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(body) });
}
const change = (body: unknown, session?: string, from?: string) => changeLogin(request("/api/admin/account", "PATCH", body, session, from));
const signIn = async (credentials: { email: string; password: string }) => (await login(request("/api/admin/login", "POST", credentials))).status;
const takeover = { email: "Store@Example.test", currentPassword: builder.password, newPassword: store.password };

before(() => {
  temporary = mkdtempSync(join(tmpdir(), "hidepot-owner-login-"));
  process.env.DATABASE_PATH = join(temporary, "test.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.APP_ORIGIN = origin;
  process.env.TRUST_PROXY = "false";
});
after(() => { closeDatabases(); rmSync(temporary, { recursive: true, force: true }); });

test("a rejected sign-in change leaves the owner's access untouched", async () => {
  const owner = upsertOwner(builder.email, builder.password);
  const session = createSession(owner.id);
  assert.equal((await change(takeover)).status, 401);
  assert.equal((await change(takeover, session, "https://attacker.example")).status, 403);
  assert.equal((await change({ ...takeover, currentPassword: "not-the-password" }, session)).status, 403);
  assert.equal((await change({ ...takeover, newPassword: "too-short" }, session)).status, 422);
  assert.equal((await change({ ...takeover, newPassword: builder.password }, session)).status, 422);
  assert.equal((await change({ ...takeover, email: "not-an-email" }, session)).status, 422);
  const other = upsertOwner("second@example.test", randomBytes(24).toString("base64url"));
  assert.equal((await change({ ...takeover, email: "second@example.test" }, session)).status, 409);
  getDatabase().prepare("DELETE FROM owners WHERE id=?").run(other.id);
  assert.equal(getSessionOwner(session)?.email, builder.email);
  assert.equal(await signIn(builder), 200);
});

test("the store owner takes over and every earlier sign-in stops working", async () => {
  const owner = upsertOwner(builder.email, builder.password);
  const session = createSession(owner.id);
  const elsewhere = createSession(owner.id);
  const response = await change(takeover, session);
  assert.equal(response.status, 200);
  const header = response.headers.get("set-cookie") || "";
  assert.match(header, /HttpOnly/i); assert.match(header, /SameSite=strict/i);
  const renewed = header.split(";")[0].split("=")[1];
  assert.equal(getSessionOwner(session), null);
  assert.equal(getSessionOwner(elsewhere), null);
  assert.deepEqual(getSessionOwner(renewed), { id: owner.id, email: store.email, role: "owner", name: "" });
  assert.equal(await signIn(builder), 401);
  assert.equal(await signIn({ email: builder.email, password: store.password }), 401);
  assert.equal(await signIn(store), 200);
  const audit = getDatabase().prepare("SELECT details FROM audit_events WHERE action='owner.login'").all() as { details: string }[];
  assert.equal(audit.length, 1);
  assert.deepEqual(JSON.parse(audit[0].details), { emailChanged: true });
});

test("a redeploy with the first owner's old settings does not bring that login back", async () => {
  const result = bootstrapOwner({ BOOTSTRAP_OWNER: "true", ADMIN_EMAIL: builder.email, ADMIN_PASSWORD_BASE64: Buffer.from(builder.password).toString("base64") });
  assert.deepEqual(result, { created: false });
  assert.equal(await signIn(builder), 401);
});

test("repeated wrong passwords are rate limited", async () => {
  const session = createSession((getDatabase().prepare("SELECT id FROM owners").get() as { id: string }).id);
  const visitor = issueVisitorToken();
  const attempt = () => changeLogin(new Request(`${origin}/api/admin/account`, { method: "PATCH", headers: { Origin: origin, "Content-Type": "application/json", Cookie: `${VISITOR_COOKIE}=${visitor}; ${SESSION_COOKIE}=${session}` }, body: JSON.stringify({ ...takeover, currentPassword: "wrong" }) }));
  const statuses: number[] = [];
  for (let index = 0; index < 9; index++) statuses.push((await attempt()).status);
  assert.deepEqual(statuses, [...Array(8).fill(403), 429]);
});
