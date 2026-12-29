import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { assertPerson, botCheckConfigured } from "../../lib/server/bot-check";
import { CUSTOMER_COOKIE, getSessionCustomer, listCustomers } from "../../lib/server/customers";
import { completeCustomerReset, completeEmailChange, confirmSignup } from "../../lib/server/customer-accounts";
import { runWithNotificationEnvironment, sendAccountEmail, type StaffEmail } from "../../lib/server/notification-transport";
import { assertGoodPassword } from "../../lib/server/password-check";
import { networkOf } from "../../lib/server/security";
import { accountsEnabled } from "../../lib/server/shop";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { DELETE as remove, PATCH as change } from "../../app/api/account/route";
import { PUT as confirmEmail } from "../../app/api/account/email/route";
import { POST as login } from "../../app/api/account/login/route";
import { POST as askReset, PUT as finishReset } from "../../app/api/account/password-reset/route";
import { POST as signup, PUT as confirm } from "../../app/api/account/signup/route";

const origin = "http://127.0.0.1:3000";
const password = `correct horse ${randomBytes(6).toString("hex")}`;
const live = { SHOP_MODE: "quotes", APP_ORIGIN: "https://store.example.test", NODE_ENV: "production", TRUST_PROXY: "true", TRUSTED_IP_HEADER: "cf-connecting-ip", DATA_ENCRYPTION_KEY: "a".repeat(64), CUSTOMER_ACCOUNTS: "true", CUSTOMER_EMAILS: "true", TURNSTILE_SITE_KEY: "0x4AAA", TURNSTILE_SECRET_KEY: "0x4BBB" };
const realFetch = globalThis.fetch;
let directory = "", leaked = "";

const visitor = () => `${VISITOR_COOKIE}=${issueVisitorToken()}`;
const request = (path: string, method: string, body: unknown, cookie = visitor(), from = origin) => new Request(`${origin}/api/account${path}`, { method, headers: { Origin: from, "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(body) });
const tokenIn = (mail: { text: string }) => /#([\w-]{43})/.exec(mail.text)![1];
const sessionOf = (response: Response) => new RegExp(`${CUSTOMER_COOKIE}=([^;]*)`).exec(response.headers.get("set-cookie") || "")?.[1];
const count = (table: string) => Number(getDatabase().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
const ask_ = (email: string, extra: object = {}, cookie?: string) => signup(request("/signup", "POST", { name: "Maria Lopez", email, password, ...extra }, cookie));
async function member(email: string) {
  const cookie = visitor(), { testEmail } = await (await ask_(email, { phone: "(760) 555-0100" }, cookie)).json();
  const session = sessionOf(await confirm(request("/signup", "PUT", { token: tokenIn(testEmail) }, cookie)))!;
  return { session, cookie: `${visitor()}; ${CUSTOMER_COOKIE}=${session}` };
}

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-accounts-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "test.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_PREVIEW: "true" });
  // Stands in for the leaked-password list, so the tests never use the network.
  globalThis.fetch = (async (url: string) => {
    assert.match(String(url), /^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/);
    return new Response(leaked);
  }) as typeof fetch;
});
beforeEach(() => { leaked = ""; getDatabase().exec("DELETE FROM rate_limits"); });
after(() => { globalThis.fetch = realFetch; closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("nothing becomes an account until the emailed link is used, and the link works once", async () => {
  const cookie = visitor(), response = await ask_("maria@example.test", { phone: "(760) 555-0100" }, cookie);
  assert.equal(response.status, 202);
  assert.equal(response.headers.get("set-cookie"), null);
  const { testEmail } = await response.json();
  assert.equal(testEmail.to, "maria@example.test");
  assert.doesNotMatch(testEmail.text, /Maria/, "the form cannot be used to write to a stranger");
  assert.equal(count("customers"), 0);
  const stored = JSON.stringify(getDatabase().prepare("SELECT * FROM customer_signups").all());
  assert.ok(!stored.includes(tokenIn(testEmail)) && !/maria|555\D?0100/i.test(stored));

  const token = tokenIn(testEmail);
  const done = await confirm(request("/signup", "PUT", { token }, cookie));
  assert.equal(done.status, 201);
  assert.match(done.headers.get("set-cookie")!, /HttpOnly/i);
  const customer = getSessionCustomer(sessionOf(done))!;
  assert.deepEqual([customer.name, customer.email, customer.phone, customer.discountPercent], ["Maria Lopez", "maria@example.test", "(760) 555-0100", 0]);
  assert.equal((await confirm(request("/signup", "PUT", { token }, cookie))).status, 410);
  assert.equal(count("customers"), 1);
});

test("the form answers the same for an address that already has an account", async () => {
  await member("known@example.test");
  const [known, unknown] = [await ask_("Known@example.test"), await ask_("unknown@example.test")];
  assert.equal(known.status, unknown.status);
  const [one, two] = [await known.json(), await unknown.json()];
  assert.deepEqual(Object.keys(one), Object.keys(two));
  assert.equal(one.testEmail.subject, "You already have an account");
  assert.doesNotMatch(one.testEmail.text, /#/, "no link that changes anything");
});

test("another browser needs the password, so nobody can prepare an account for someone else", async () => {
  const { testEmail } = await (await ask_("victim@example.test")).json(), token = tokenIn(testEmail);
  const attempt = (extra: object = {}) => confirm(request("/signup", "PUT", { token, ...extra }));
  assert.equal((await attempt()).status, 403);
  assert.equal((await attempt({ password: "not the password" })).status, 403);
  assert.equal(listCustomers().some(({ email }) => email === "victim@example.test"), false);
  assert.equal((await attempt({ password })).status, 201);
});

test("links stop working after their time", async () => {
  const { testEmail } = await (await ask_("late@example.test")).json();
  assert.throws(() => confirmSignup(tokenIn(testEmail), "anyone", password, Date.now() + 25 * 60 * 60 * 1000), { status: 410 });
  await member("late-reset@example.test");
  const reset = (await (await askReset(request("/password-reset", "POST", { email: "late-reset@example.test" }))).json()).testEmail;
  await assert.rejects(completeCustomerReset(tokenIn(reset), `${password} new`, Date.now() + 31 * 60 * 1000), { status: 410 });
  await assert.rejects(completeEmailChange(tokenIn(reset), null, password), { status: 410 }, "a password link cannot change the email");
});

test("signing in never tells whether an email has an account, even after trying to register it", async () => {
  await member("exists@example.test");
  const guess = `${password} guess`, answers = [];
  for (const email of ["exists@example.test", "pending@example.test", "neither@example.test"]) {
    if (!email.startsWith("neither")) await ask_(email, { password: guess });
    const response = await login(request("/login", "POST", { email, password: guess }));
    answers.push([response.status, await response.text(), response.headers.get("set-cookie")]);
  }
  assert.equal(answers[0][0], 401);
  assert.deepEqual(answers[1], answers[0]); assert.deepEqual(answers[2], answers[0]);
});

test("a forgotten password is replaced once and every device is signed out", async () => {
  const { session } = await member("forgot@example.test");
  const ask = (email: string) => askReset(request("/password-reset", "POST", { email }));
  const [mine, nobody] = await Promise.all([ask("forgot@example.test"), ask("nobody@example.test")]);
  assert.equal(mine.status, nobody.status);
  assert.deepEqual(await nobody.json(), {});
  const token = tokenIn((await mine.json()).testEmail), next = `${password} again`;
  const save = (value: string) => finishReset(request("/password-reset", "PUT", { token, password: value }));
  assert.equal((await save("short")).status, 422);
  assert.equal((await save(next)).status, 200);
  assert.equal(getSessionCustomer(session), null);
  assert.equal((await save(next)).status, 410);
  assert.equal((await login(request("/login", "POST", { email: "forgot@example.test", password }))).status, 401);
  assert.equal((await login(request("/login", "POST", { email: "forgot@example.test", password: next }))).status, 200);
});

test("details, password and email can be changed, and lock-out changes need the password", async () => {
  const mine = await member("change@example.test"), other = sessionOf(await login(request("/login", "POST", { email: "change@example.test", password })))!;
  const send = (body: object, cookie = mine.cookie, from?: string) => change(request("", "PATCH", body, cookie, from));
  const me = () => getSessionCustomer(mine.session)!;
  assert.equal((await send({ change: "details", name: "Maria L", phone: "" }, visitor())).status, 401);
  assert.equal((await send({ change: "details", name: "Maria L", phone: "" }, mine.cookie, "https://attacker.example")).status, 403);
  assert.equal((await send({ change: "details", name: "Maria L", phone: "123" })).status, 422);
  assert.equal((await send({ change: "details", name: "Maria L", phone: "", discountPercent: 90 })).status, 422);
  assert.equal((await send({ change: "details", name: "Maria L", phone: "+1 760 555 0101" })).status, 200);
  assert.deepEqual([me().name, me().phone, me().email], ["Maria L", "+1 760 555 0101", "change@example.test"]);

  const next = `${password} next`;
  assert.equal((await send({ change: "password", currentPassword: "wrong", password: next })).status, 403);
  assert.equal((await send({ change: "password", currentPassword: password, password: next })).status, 200);
  assert.ok(me()); assert.equal(getSessionCustomer(other), null, "other devices are signed out");

  getDatabase().exec("DELETE FROM rate_limits");
  await member("taken@example.test");
  assert.equal((await send({ change: "email", currentPassword: password, email: "moved@example.test" })).status, 403);
  const taken = await (await send({ change: "email", currentPassword: next, email: "taken@example.test" })).json();
  assert.equal(taken.testEmail.subject, "This email already has an account");
  const { testEmail } = await (await send({ change: "email", currentPassword: next, email: "Moved@example.test" })).json();
  assert.equal(testEmail.to, "moved@example.test");
  assert.equal(me().email, "change@example.test", "the old email stays until the new one is confirmed");
  const use = (cookie = mine.cookie, extra: object = {}) => confirmEmail(request("/email", "PUT", { token: tokenIn(testEmail), ...extra }, cookie));
  const stranger = await member("stranger@example.test");
  for (const cookie of [visitor(), stranger.cookie]) assert.equal((await use(cookie)).status, 403, "a stranger's click changes nothing");
  assert.equal((await use(visitor(), { password: "wrong" })).status, 403);
  assert.equal(me().email, "change@example.test");
  assert.equal((await use()).status, 200);
  assert.equal((await use()).status, 410);
  assert.equal(me().email, "moved@example.test");
  assert.equal((await login(request("/login", "POST", { email: "moved@example.test", password: next }))).status, 200);
});

test("deleting an account needs the password and removes everything about it", async () => {
  const { session, cookie } = await member("leaving@example.test"), customers = count("customers");
  assert.equal((await remove(request("", "DELETE", { currentPassword: "wrong" }, cookie))).status, 403);
  await askReset(request("/password-reset", "POST", { email: "leaving@example.test" }));
  assert.equal((await remove(request("", "DELETE", { currentPassword: password }, cookie))).status, 200);
  assert.equal(getSessionCustomer(session), null);
  assert.equal(count("customers"), customers - 1);
  for (const table of ["customer_sessions", "customer_links"]) assert.equal(getDatabase().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE customer_id NOT IN (SELECT id FROM customers)`).get()!.n, 0);
  assert.equal((await login(request("/login", "POST", { email: "leaving@example.test", password }))).status, 401);
});

test("passwords are long, not obvious, and not known from a leak", async () => {
  const check = (value: string) => assertGoodPassword(value, "maria.gonzalez.lopez@example.test");
  for (const bad of ["fourteen chars", "Maria Gonzalez Lopez", "home improvement depot", "aaaaaaaaaaaaaaaaaaaa"]) await assert.rejects(check(bad), { status: 422 }, bad);
  await check("río verde casa azul");
  leaked = `${createHash("sha1").update(password).digest("hex").toUpperCase().slice(5)}:12\r\n${"0".repeat(35)}:0`;
  await assert.rejects(check(password), { status: 422 });
  await assertGoodPassword(password, "a@example.test", (async () => { throw new Error("offline"); }) as unknown as typeof fetch);
});

test("repeated tries and repeated emails are limited", async () => {
  const cookie = visitor();
  const tries = []; for (let index = 0; index < 9; index++) tries.push((await login(request("/login", "POST", { email: "victim@example.test", password: "wrong password here" }, cookie))).status);
  assert.deepEqual([tries[0], tries.at(-1)], [401, 429]);
  const ask = (path: "/signup" | "/password-reset", who: string) => path === "/signup" ? ask_("flooded@example.test", {}, who) : askReset(request(path, "POST", { email: "flooded@example.test" }, who));
  const mails = []; for (let index = 0; index < 5; index++) mails.push((await ask("/signup", cookie)).status);
  assert.deepEqual(mails, [202, 202, 202, 202, 429]);
  assert.equal((await ask("/signup", visitor())).status, 202, "a stranger does not use up the customer's share");
  assert.equal((await ask("/password-reset", cookie)).status, 202, "each kind of email counts by itself");
});

test("a password reset wins over a change that was already under way", async () => {
  const { session, cookie } = await member("race@example.test"), reset = (await (await askReset(request("/password-reset", "POST", { email: "race@example.test" }))).json()).testEmail;
  const usual = globalThis.fetch, safe = `${password} victim`;
  let first = true;
  globalThis.fetch = (async (...sent: Parameters<typeof fetch>) => { if (first) { first = false; await completeCustomerReset(tokenIn(reset), safe); } return usual(...sent); }) as typeof fetch;
  try { assert.equal((await change(request("", "PATCH", { change: "password", currentPassword: password, password: `${password} thief` }, cookie))).status, 409); }
  finally { globalThis.fetch = usual; }
  assert.equal(getSessionCustomer(session), null);
  assert.equal((await login(request("/login", "POST", { email: "race@example.test", password: safe }))).status, 200);
});

test("addresses from one IPv6 block count as one network", () => {
  assert.equal(networkOf("2001:db8:1:2:aaaa::1"), networkOf("2001:0db8:1:2:ffff:1:2:3"));
  assert.notEqual(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:3::1"));
  assert.equal(networkOf("::1"), "0:0:0:0");
  assert.equal(networkOf("2001:db8::"), "2001:db8:0:0");
  assert.equal(networkOf("203.0.113.9"), "203.0.113.9");
});

test("the bot check accepts only a pass for this website and this form", async () => {
  const sent = request("/signup", "POST", {});
  const verify = (result: object, token = "pass") => assertPerson(token, "signup", sent, (async () => Response.json(result)) as unknown as typeof fetch);
  await assertPerson("", "signup", sent);
  Object.assign(process.env, { TURNSTILE_SITE_KEY: "0x4AAA", TURNSTILE_SECRET_KEY: "0x4BBB" });
  try {
    await verify({ success: true, hostname: "127.0.0.1", action: "signup" });
    await assert.rejects(verify({ success: true, hostname: "127.0.0.1", action: "signup" }, ""), { status: 403 });
    for (const bad of [{ success: false }, { success: true, hostname: "attacker.example", action: "signup" }, { success: true, hostname: "127.0.0.1", action: "reset" }]) await assert.rejects(verify(bad), { status: 403 });
    await assert.rejects(assertPerson("pass", "signup", sent, (async () => { throw new Error("offline"); }) as unknown as typeof fetch), { status: 503 });
    assert.equal((await ask_("robot@example.test")).status, 403);
  } finally { delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY; }
});

test("the public site opens accounts only when emails, the bot check and the switch are all on", async () => {
  assert.equal(accountsEnabled(live), true);
  for (const missing of ["CUSTOMER_ACCOUNTS", "CUSTOMER_EMAILS", "TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY", "SHOP_MODE"]) assert.equal(accountsEnabled({ ...live, [missing]: undefined }), false, missing);
  assert.equal(botCheckConfigured({ ...live, TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" }), false, "practice keys never count in public");
});

test("on the public site the email is really sent and never shown on the page", async () => {
  const saved = { ...process.env }, sent: StaffEmail[] = [];
  Object.assign(process.env, live, { DATA_ENCRYPTION_KEY: saved.DATA_ENCRYPTION_KEY });
  try {
    const shown = await runWithNotificationEnvironment({ NOTIFICATION_PROVIDER: "cloudflare", NOTIFICATION_FROM: "alerts@example.test", NOTIFICATION_EMAIL: "staff@example.test", APP_ORIGIN: live.APP_ORIGIN, CUSTOMER_EMAIL_ADDRESS: "hello@example.test", EMAIL: { send: async (message: StaffEmail) => { sent.push(message); } } },
      () => sendAccountEmail({ to: "maria@example.test", subject: "Hello", text: "Text" }));
    assert.equal(shown, undefined);
    assert.deepEqual(sent.map(({ to, from }) => [to, from]), [["maria@example.test", "hello@example.test"]]);
  } finally { for (const name of Object.keys(live)) if (name in saved) process.env[name as "PORT"] = saved[name]; else delete process.env[name]; }
});
