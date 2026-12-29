import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { DELETE as clearReady, PUT as putReady } from "../../app/api/admin/inquiries/[id]/ready/route";
import { readyMessage, textNumber } from "../../lib/ready";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { closeDatabases } from "../../lib/server/db";
import { getInquiry, saveInquiry } from "../../lib/server/inquiries";

const origin = "http://127.0.0.1:3000";
let directory = "", cookie = "", id = "";
const call = (handler: typeof putReady, method: string, body?: object, as = cookie, target = id) => handler(new Request(`${origin}/api/admin/inquiries/${target}/ready`, { method, headers: { Origin: origin, Cookie: as, "Content-Type": "application/json" }, body: body && JSON.stringify(body) }), { params: Promise.resolve({ id: target }) });
const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-ready-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "ready.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_MODE: "quotes", SHOP_PREVIEW: "false" });
  cookie = `${SESSION_COOKIE}=${createSession(upsertOwner("owner@example.test", randomBytes(12).toString("base64url")).id)}`;
  id = saveInquiry({ name: "Test Person", email: "person@example.test", message: "A quote for my kitchen, please.", type: "quote", consent: true }, randomBytes(16).toString("hex")).id;
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("the message says what, when and where in plain words", () => {
  assert.equal(readyMessage("HID-1", { kind: "pickup", day: "2027-01-05", from: "09:00", to: "12:30" }), "Home Improvement Depot: your order HID-1 is ready. Pick it up on Tuesday, January 5, between 9 AM and 12:30 PM at 3751 S Dogwood Rd, El Centro. Questions? Call (760) 688-4868.");
  assert.match(readyMessage("HID-1", { kind: "delivery", day: "2027-01-05", from: "13:00", to: "17:00" }), /is set for delivery on Tuesday, January 5, between 1 PM and 5 PM\./);
  assert.deepEqual(["(760) 555-0100", "1 760 555 0100", "+52 686 555 0100", "555-0100", "", undefined].map(textNumber), ["+17605550100", "+17605550100", "+526865550100", null, null, null]);
});
test("only a signed-in team member sets the time, and a mistake changes nothing", async () => {
  const good = { kind: "pickup", day, from: "09:00", to: "12:00" };
  assert.equal((await call(putReady, "PUT", good, "")).status, 401);
  for (const bad of [{ ...good, to: "08:00" }, { ...good, day: "2027-02-30" }, { ...good, day: "2020-01-01" }, { ...good, kind: "mail" }, { ...good, from: "9" }, { ...good, extra: 1 }]) assert.equal((await call(putReady, "PUT", bad)).status, 422);
  assert.equal(getInquiry(id)!.ready, null);
  assert.equal((await call(putReady, "PUT", good, cookie, "00000000-0000-4000-8000-000000000000")).status, 404);
  assert.equal((await call(putReady, "PUT", good)).status, 200);
  assert.deepEqual(getInquiry(id)!.ready, good);
  assert.equal((await call(putReady, "PUT", { ...good, kind: "delivery" })).status, 200);
  assert.equal(getInquiry(id)!.ready!.kind, "delivery");
  assert.equal((await call(clearReady, "DELETE", undefined, "")).status, 401);
  assert.equal((await call(clearReady, "DELETE")).status, 200);
  assert.equal(getInquiry(id)!.ready, null);
});
