import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { createSession, getSessionOwner, SESSION_COOKIE, tokenHash, upsertOwner } from "../../lib/server/auth";
import { runWithNotificationEnvironment, type StaffEmail } from "../../lib/server/notification-transport";
import { completePasswordReset, recoverOwner, requestPasswordReset } from "../../lib/server/owner-recovery";
import { checkSecondStep, codeAt, confirmSecondStep, newBackupCodes, secondStepStatus, startSecondStep } from "../../lib/server/second-step";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { POST as login } from "../../app/api/admin/login/route";
import { POST as secondStep } from "../../app/api/admin/second-step/route";
import { POST as makeInvite } from "../../app/api/admin/people/route";
import { PATCH as changeLogin } from "../../app/api/admin/account/route";
import { POST as askReset, PUT as finishReset } from "../../app/api/admin/password-reset/route";

const origin = "http://127.0.0.1:3000";
const owner = { id: "", email: "owner@example.test", password: randomBytes(24).toString("base64url") };
const STEP = 30_000;
let temporary = "";
let mail: StaffEmail[] = [];

const environment = { NOTIFICATION_PROVIDER: "cloudflare", NOTIFICATION_FROM: "alerts@example.test", NOTIFICATION_EMAIL: "staff@example.test", APP_ORIGIN: origin, EMAIL: { send: async (message: StaffEmail) => { mail.push(message); } } };
const withMail = <T>(operation: () => T) => runWithNotificationEnvironment(environment, operation);
function request(path: string, method: string, body: unknown, session?: string, from = origin) {
  const cookie = `${VISITOR_COOKIE}=${issueVisitorToken()}${session ? `; ${SESSION_COOKIE}=${session}` : ""}`;
  return new Request(`${origin}${path}`, { method, headers: { Origin: from, "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(body) });
}
const signIn = (extra: object = {}) => withMail(() => login(request("/api/admin/login", "POST", { email: owner.email, password: owner.password, ...extra })));
const manage = (body: unknown, session?: string, from?: string) => withMail(() => secondStep(request("/api/admin/second-step", "POST", body, session, from)));
const phone = (key: string, offset = 0) => {
  const bits = [...key.replace(/ /g, "")].map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  return codeAt(Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2))), Math.floor(Date.now() / STEP) + offset);
};
const clearLimits = () => getDatabase().exec("DELETE FROM rate_limits");

before(() => {
  temporary = mkdtempSync(join(tmpdir(), "hidepot-recovery-"));
  process.env.DATABASE_PATH = join(temporary, "test.db");
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.APP_ORIGIN = origin;
  process.env.TRUST_PROXY = "false";
  owner.id = upsertOwner(owner.email, owner.password).id;
});
after(() => { closeDatabases(); rmSync(temporary, { recursive: true, force: true }); });

test("phone codes match the published RFC 6238 examples", () => {
  const secret = Buffer.from("12345678901234567890");
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const) assert.equal(codeAt(secret, Math.floor(seconds / 30)), code);
});

test("an unfinished set-up never blocks sign-in", async () => {
  const session = createSession(owner.id);
  assert.equal((await manage({ action: "start", password: owner.password })).status, 401);
  assert.equal((await manage({ action: "start", password: owner.password }, session, "https://attacker.example")).status, 403);
  assert.equal((await manage({ action: "start", password: "wrong" }, session)).status, 403);
  const setup = await (await manage({ action: "start", password: owner.password }, session)).json();
  assert.match(setup.image, /^data:image\/svg\+xml;base64,/);
  assert.equal(setup.backupCodes.length, 10);
  assert.equal((await manage({ action: "confirm", code: setup.backupCodes[0] }, session)).status, 401);
  assert.equal(secondStepStatus(owner.id).active, false);
  const response = await signIn();
  assert.equal(response.status, 200);
  assert.ok(response.headers.get("set-cookie"));
});

test("the second step guards sign-in, each code works once, and backup codes replace a lost phone", async () => {
  const session = createSession(owner.id), elsewhere = createSession(owner.id);
  const setup = await (await manage({ action: "start", password: owner.password }, session)).json();
  mail = [];
  const first = phone(setup.key, -1);
  assert.equal((await manage({ action: "confirm", code: first }, session)).status, 200);
  assert.ok(getSessionOwner(session)); assert.equal(getSessionOwner(elsewhere), null);
  assert.deepEqual(mail.map(({ to, subject }) => [to, subject]), [[owner.email, "The second sign-in step is on"]]);

  const asked = await signIn();
  assert.deepEqual(await asked.json(), { secondStep: true });
  assert.equal(asked.headers.get("set-cookie"), null, "a password alone must not open a session");
  const wrongPassword = await signIn({ password: "wrong", code: phone(setup.key) });
  assert.equal(wrongPassword.status, 401);
  assert.doesNotMatch(JSON.stringify(await wrongPassword.json()), /secondStep/);
  assert.equal((await signIn({ code: first })).status, 401, "a used code must not work again");
  const code = phone(setup.key);
  assert.equal((await signIn({ code })).status, 200);
  assert.equal((await signIn({ code })).status, 401);

  mail = [];
  const backup = setup.backupCodes[3] as string;
  assert.equal((await signIn({ code: ` ${backup.toLowerCase()} ` })).status, 200);
  assert.match(mail[0].text, /codes left: 9/);
  assert.equal((await signIn({ code: backup })).status, 401);

  const stored = JSON.stringify([getDatabase().prepare("SELECT * FROM owner_second_steps").all(), getDatabase().prepare("SELECT * FROM owner_backup_codes").all()]);
  assert.ok(!stored.includes(backup.replace("-", "")) && !stored.includes(setup.key.replace(/ /g, "")));

  const renewed = await (await manage({ action: "new-codes", password: owner.password, code: setup.backupCodes[4] }, session)).json();
  assert.equal((await signIn({ code: setup.backupCodes[5] })).status, 401, "old backup codes stop working");
  assert.equal((await manage({ action: "turn-off", password: owner.password, code: "000000" }, session)).status, 401);
  assert.equal((await manage({ action: "turn-off", password: owner.password, code: renewed.backupCodes[0] }, session)).status, 200);
  assert.ok((await signIn()).headers.get("set-cookie"));
});

test("guessing codes is limited", () => {
  clearLimits();
  const setup = startSecondStep(owner);
  confirmSecondStep(owner.id, phone(setup.key), "none");
  clearLimits();
  for (let index = 0; index < 10; index++) assert.throws(() => checkSecondStep(owner.id, "ABCDEFGHIJ"), /not right/);
  assert.throws(() => checkSecondStep(owner.id, setup.backupCodes[0]), /Too many requests/);
  clearLimits();
  assert.equal(checkSecondStep(owner.id, setup.backupCodes[0]), "backup");
});

test("a reset link works once, expires, keeps the second step and says nothing about unknown addresses", async () => {
  clearLimits(); mail = [];
  assert.equal(secondStepStatus(owner.id).active, true);
  const ask = (email: string) => withMail(() => askReset(request("/api/admin/password-reset", "POST", { email })));
  const [known, unknown] = await Promise.all([ask(owner.email), ask("stranger@example.test")]);
  assert.deepEqual([known.status, await known.json()], [unknown.status, await unknown.json()]);
  assert.deepEqual(mail.map(({ to }) => to), [owner.email]);
  const token = /\/admin\/reset#([A-Za-z0-9_-]{43})\n/.exec(mail[0].text)![1];
  assert.ok(!JSON.stringify(getDatabase().prepare("SELECT * FROM owner_password_resets").all()).includes(token));

  const session = createSession(owner.id);
  const use = (value: string, password: string) => withMail(() => finishReset(request("/api/admin/password-reset", "PUT", { token: value, password })));
  const next = randomBytes(24).toString("base64url");
  assert.equal((await use(token, "too-short")).status, 422);
  assert.equal((await use("x".repeat(43), next)).status, 410);
  assert.equal((await use(token, next)).status, 200);
  assert.equal((await use(token, next)).status, 410);
  assert.equal(getSessionOwner(session), null);
  assert.equal(mail.at(-1)!.subject, "Your dashboard password was changed");
  assert.equal((await signIn()).status, 401);
  owner.password = next;
  assert.deepEqual(await (await signIn()).json(), { secondStep: true });

  mail = [];
  await withMail(() => requestPasswordReset(owner.email, origin, Date.now() - 31 * 60_000));
  const old = /#(\S{43})/.exec(mail[0].text)![1];
  await assert.rejects(completePasswordReset(old, next), /expired/);
  await withMail(() => requestPasswordReset(owner.email, origin));
  await withMail(() => requestPasswordReset(owner.email, origin));
  const [earlier, later] = [mail[1], mail[2]].map(({ text }) => /#(\S{43})/.exec(text)![1]);
  const final = randomBytes(24).toString("base64url");
  await withMail(() => completePasswordReset(earlier, final));
  owner.password = final;
  await assert.rejects(completePasswordReset(later, next), /expired/, "using one link ends the others");
});

test("a stolen password with an open dashboard cannot invite people or change the sign-in without the code", async () => {
  clearLimits(); mail = [];
  const session = createSession(owner.id);
  const invite = (extra: object = {}) => makeInvite(request("/api/admin/people", "POST", { name: "Sample Helper", email: "helper@example.test", password: owner.password, ...extra }, session));
  const change = (extra: object = {}) => withMail(() => changeLogin(request("/api/admin/account", "PATCH", { email: "moved@example.test", currentPassword: owner.password, newPassword: `${owner.password}-new`, ...extra }, session)));
  assert.equal((await invite()).status, 422);
  assert.equal((await invite({ code: "000000" })).status, 401);
  assert.equal((await change()).status, 422);
  const codes = newBackupCodes(owner.id);
  assert.equal((await invite({ code: codes[0] })).status, 200);
  await withMail(() => requestPasswordReset(owner.email, origin));
  const sentToOldAddress = /#(\S{43})/.exec(mail[0].text)![1];
  assert.equal((await change({ code: codes[1] })).status, 200);
  assert.deepEqual([mail[1].to, mail[1].subject], [owner.email, "Your dashboard sign-in was changed"]);
  await assert.rejects(completePasswordReset(sentToOldAddress, owner.password), /expired/, "a link sent to the old address must stop working");
  getDatabase().prepare("UPDATE owners SET email=? WHERE id=?").run(owner.email, owner.id);
});

test("a mail outage does not break a reset request", async () => {
  await runWithNotificationEnvironment({ ...environment, EMAIL: { send: async () => { throw new Error("offline"); } } }, () => requestPasswordReset(owner.email, origin));
});

test("publishing with a recovery value lets a fully locked-out owner back in, once", async () => {
  clearLimits();
  assert.equal(recoverOwner({}), false);
  assert.equal(recoverOwner({ OWNER_RECOVERY: "short" }), false);
  assert.equal(secondStepStatus(owner.id).active, true);
  const next = randomBytes(24).toString("base64url");
  const values = { OWNER_RECOVERY: randomBytes(16).toString("hex"), ADMIN_EMAIL: owner.email, ADMIN_PASSWORD_BASE64: Buffer.from(next).toString("base64") };
  assert.equal(recoverOwner(values), true);
  for (const table of ["owner_invites", "owner_password_resets", "sessions"]) assert.equal(getDatabase().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n, 0);
  owner.password = next;
  assert.ok((await signIn()).headers.get("set-cookie"));
  const setup = startSecondStep(owner);
  confirmSecondStep(owner.id, phone(setup.key), tokenHash("none"));
  assert.equal(recoverOwner(values), false, "restarting the website must not turn the second step off again");
  assert.equal(secondStepStatus(owner.id).active, true);
});
