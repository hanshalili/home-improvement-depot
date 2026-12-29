import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { createSession, getSessionOwner, SESSION_COOKIE, upsertOwner, type Owner } from "../../lib/server/auth";
import { readSourceCatalog } from "../../lib/server/catalog";
import { peopleSummary } from "../../lib/server/people";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { PUT as accept } from "../../app/api/admin/invite/route";
import { POST as login } from "../../app/api/admin/login/route";
import { DELETE as remove, POST as invite } from "../../app/api/admin/people/route";
import { GET as inquiries } from "../../app/api/admin/inquiries/route";
import { PATCH as visibility } from "../../app/api/admin/products/[id]/route";
import { PUT as saveLevel } from "../../app/api/admin/levels/route";

const origin = "http://127.0.0.1:3000";
const secret = () => randomBytes(24).toString("base64url");
const password = secret(), theirs = secret();
let owner: Owner, session = "", temporary = "";
function request(path: string, method: string, body?: unknown, token?: string, from = origin) {
  const cookie = `${VISITOR_COOKIE}=${issueVisitorToken()}${token ? `; ${SESSION_COOKIE}=${token}` : ""}`;
  return new Request(`${origin}${path}`, { method, headers: { Origin: from, "Content-Type": "application/json", Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
const ask = (body: object = {}, token = session, from?: string) => invite(request("/api/admin/people", "POST", { name: "Sample Helper", email: "Helper@Example.test", password, ...body }, token, from));
const join_ = (token: string, value = theirs) => accept(request("/api/admin/invite", "PUT", { token, password: value }));
const signIn = (value = theirs) => login(request("/api/admin/login", "POST", { email: "helper@example.test", password: value }));
const tokenOf = async (response: Response) => ((await response.json()) as { link: string }).link.split("/admin/invite#")[1];
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0].split("=")[1];

before(() => {
  temporary = mkdtempSync(join(tmpdir(), "hidepot-people-"));
  process.env.DATABASE_PATH = join(temporary, "test.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.APP_ORIGIN = origin;
  process.env.TRUST_PROXY = "false";
  process.env.SHOP_PREVIEW = "true";
  owner = upsertOwner("owner@example.test", password);
  session = createSession(owner.id);
});
after(() => { closeDatabases(); rmSync(temporary, { recursive: true, force: true }); });

test("only the owner, with the password, can invite; the link works once and is never stored", async () => {
  assert.equal((await ask({}, "")).status, 401);
  assert.equal((await ask({}, session, "https://attacker.example")).status, 403);
  assert.equal((await ask({ password: "wrong" })).status, 403);
  assert.equal((await ask({ email: owner.email })).status, 409);
  const replaced = await tokenOf(await ask());
  const token = await tokenOf(await ask());
  assert.equal((await join_(replaced)).status, 410);
  assert.ok(!JSON.stringify(getDatabase().prepare("SELECT * FROM owner_invites").all()).includes(token));
  assert.equal((await signIn()).status, 401, "an invitation alone gives no access");
  assert.equal((await join_(token, "short")).status, 422);
  assert.equal((await join_(token)).status, 200);
  assert.equal((await join_(token)).status, 410);
  const old = await tokenOf(await ask({ email: "late@example.test" }));
  getDatabase().exec("UPDATE owner_invites SET expires_at=1");
  assert.equal((await join_(old)).status, 410);
});

test("an invited person manages products and requests under their own name, not settings or people", async () => {
  const member = cookieOf(await signIn());
  assert.equal(getSessionOwner(member)?.role, "member");
  assert.equal((await inquiries(request("/api/admin/inquiries", "GET", undefined, member))).status, 200);
  const product = readSourceCatalog().products[0];
  assert.equal((await visibility(request("/api/admin/products/x", "PATCH", { published: false }, member), { params: Promise.resolve({ id: product.id }) })).status, 200);
  assert.equal((await ask({ email: "third@example.test", password: theirs }, member)).status, 403);
  assert.equal((await remove(request("/api/admin/people", "DELETE", { id: owner.id }, member))).status, 403);
  assert.equal((await saveLevel(request("/api/admin/levels", "PUT", { name: "Friends", percent: 50 }, member))).status, 403);
  const { changes, people } = peopleSummary();
  assert.deepEqual([changes[0].who, changes[0].what], ["Sample Helper", `changed the visibility of ${product.name}`]);
  assert.deepEqual(people.map(({ name, owner: isOwner }) => [name, isOwner]), [["Owner", true], ["Sample Helper", false]]);
});

test("removing someone ends their access at once, keeps their history and allows a later invitation", async () => {
  const member = cookieOf(await signIn());
  const id = getSessionOwner(member)!.id;
  assert.equal((await remove(request("/api/admin/people", "DELETE", { id: owner.id }, session))).status, 404, "the owner cannot be removed");
  const pending = await tokenOf(await ask());
  assert.equal((await remove(request("/api/admin/people", "DELETE", { id }, session))).status, 200);
  assert.equal(getSessionOwner(member), null);
  assert.equal((await inquiries(request("/api/admin/inquiries", "GET", undefined, member))).status, 401);
  assert.equal((await signIn()).status, 401);
  assert.equal((await join_(pending)).status, 410, "a waiting link for a removed person stops working");
  assert.ok(peopleSummary().changes.some(({ who }) => who === "Sample Helper"));
  assert.equal(peopleSummary().people.length, 1);
  const again = secret();
  assert.equal((await join_(await tokenOf(await ask()), again)).status, 200);
  assert.equal((await signIn()).status, 401);
  assert.equal(getSessionOwner(cookieOf(await signIn(again)))!.id, id);
});
