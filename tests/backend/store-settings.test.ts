import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { PUT as putStore } from "../../app/api/admin/store/route";
import { createSession, SESSION_COOKIE, upsertOwner } from "../../lib/server/auth";
import { closeDatabases } from "../../lib/server/db";
import { getInquiry, saveInquiry } from "../../lib/server/inquiries";
import { getStoreSettings } from "../../lib/server/store-settings";
import { appointmentDays, factsOf, NO_FACTS, NO_SETTINGS, promiseText, quoteDueAt, sellingUnit, shownNumber, storeDate, storeYear, textLink } from "../../lib/store-settings";

const origin = "http://127.0.0.1:3000";
let directory = "", cookie = "";
const save = (body: object, as = cookie) => putStore(new Request(`${origin}/api/admin/store`, { method: "PUT", headers: { Origin: origin, Cookie: as, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const ask = (type = "quote") => getInquiry(saveInquiry({ name: "Test Person", email: "person@example.test", message: "A quote for my kitchen, please.", type, consent: true }, randomBytes(16).toString("hex")).id)!;

before(() => {
  directory = mkdtempSync(join(tmpdir(), "hidepot-store-"));
  Object.assign(process.env, { DATABASE_PATH: join(directory, "store.db"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), APP_ORIGIN: origin, TRUST_PROXY: "false", SHOP_MODE: "quotes", SHOP_PREVIEW: "false" });
  cookie = `${SESSION_COOKIE}=${createSession(upsertOwner("owner@example.test", randomBytes(12).toString("base64url")).id)}`;
});
after(() => { closeDatabases(); rmSync(directory, { recursive: true, force: true }); });

test("business days skip the weekend and follow the store's clock", () => {
  const due = (sent: string, days: number) => new Date(quoteDueAt(Date.parse(sent), days)).toISOString();
  assert.equal(due("2026-12-28T17:00:00Z", 1), "2026-12-30T07:59:59.000Z", "Monday to the end of Tuesday");
  assert.equal(due("2027-01-02T01:00:00Z", 1), "2027-01-05T07:59:59.000Z", "Friday evening to the end of Monday");
  assert.equal(due("2027-01-02T20:00:00Z", 2), "2027-01-06T07:59:59.000Z", "Saturday counts from Monday");
  assert.equal(due("2027-03-12T20:00:00Z", 1), "2027-03-16T06:59:59.000Z", "over the clock change in March");
});
test("the day and the year are the store's, on the server and in the browser", () => {
  // At 10 PM on New Year's Eve in El Centro it is already the next year in most of the world.
  assert.equal(storeYear(new Date("2027-01-01T06:00:00Z")), "2026");
  assert.equal(storeYear(new Date("2027-01-01T08:00:00Z")), "2027");
  // The same for the day, in winter and in summer.
  for (const [time, day] of [["2027-01-01T07:59:59Z", "2026-12-31"], ["2027-01-01T08:00:00Z", "2027-01-01"], ["2026-07-02T06:59:59Z", "2026-07-01"], ["2026-07-02T07:00:00Z", "2026-07-02"]]) assert.equal(storeDate(Date.parse(time)), day, time);
  // An appointment can be asked for from today to a year from now.
  assert.deepEqual(appointmentDays(Date.parse("2026-12-30T05:30:00Z")), { first: "2026-12-29", last: "2027-12-29" });
  assert.deepEqual(appointmentDays(Date.parse("2028-02-01T20:00:00Z")), { first: "2028-02-01", last: "2029-01-31" });
});
test("nothing is promised until the store says so, and a given promise never moves", async () => {
  assert.deepEqual(getStoreSettings(), NO_SETTINGS);
  assert.equal(promiseText(getStoreSettings()), "");
  assert.equal(ask().promise, undefined);
  assert.equal((await save({ quoteDays: 1, holdDays: 30 }, "")).status, 401);
  for (const bad of [{ quoteDays: 0, holdDays: null }, { quoteDays: 1.5, holdDays: null }, { quoteDays: 99, holdDays: null }, { quoteDays: 1 }]) assert.equal((await save(bad)).status, 422);
  assert.equal((await save({ quoteDays: 1, holdDays: 30 })).status, 200);
  assert.equal(promiseText(getStoreSettings()), "We send your quote within 1 business day. The prices in it are held for 30 days.");
  const sent = ask();
  assert.equal(sent.promise?.holdDays, 30);
  assert.equal(sent.overdue, false);
  assert.equal(ask("general").promise, undefined);
  assert.equal((await save({ quoteDays: null, holdDays: 7 })).status, 200);
  assert.equal(promiseText(getStoreSettings()), "Prices in a quote are held for 7 days.");
  assert.deepEqual(getInquiry(sent.id)!.promise, sent.promise);
  assert.equal((await save({ quoteDays: null, holdDays: null, textNumber: "555-0100" })).status, 422);
  assert.equal((await save({ quoteDays: null, holdDays: null, textNumber: "(760) 555-0100" })).status, 200);
  assert.equal(getStoreSettings().textNumber, "+17605550100");
  assert.equal(shownNumber("+17605550100"), "(760) 555-0100");
  assert.equal(textLink("+17605550100", "Question about B36: "), "sms:+17605550100?&body=Question%20about%20B36%3A%20");
  assert.equal((await save({ quoteDays: null, holdDays: null, textNumber: "" })).status, 200);
  assert.deepEqual(getStoreSettings(), NO_SETTINGS);
});

test("store facts and links are saved only when they are safe, and are empty until then", async () => {
  const none = { quoteDays: null, holdDays: null };
  assert.equal((await save({ ...none, hours: "Mon to Fri, 8 AM to 5 PM\r\nSat, 9 AM to 2 PM  ", delivery: " We deliver in El Centro. ", flooringUnit: "box" })).status, 200);
  assert.deepEqual([getStoreSettings().hours, getStoreSettings().delivery, getStoreSettings().returns, getStoreSettings().flooringUnit], ["Mon to Fri, 8 AM to 5 PM\nSat, 9 AM to 2 PM", "We deliver in El Centro.", null, "box"]);
  assert.equal(sellingUnit("flooring", getStoreSettings()), "box");
  assert.equal(sellingUnit("countertops", getStoreSettings()), null);
  assert.equal(sellingUnit("cabinets", getStoreSettings()), null);
  // Each link must be an address on its own service.
  for (const bad of [{ reviewUrl: "https://example.com/review" }, { reviewUrl: "javascript:alert(1)" }, { instagramUrl: "https://instagram.com.example.org/store" }, { facebookUrl: "https://user:secret@facebook.com/store" }, { yelpUrl: "https://facebook.com/store" }, { instagramUrl: "https://notinstagram.com/store" }]) {
    const response = await save({ ...none, ...bad });
    assert.equal(response.status, 422, JSON.stringify(bad));
    assert.match((await response.json() as { error: string }).error, /^Nothing was changed\. Paste the (Google|Instagram|Facebook|Yelp) link/);
  }
  assert.equal((await save({ ...none, reviewUrl: "g.page/r/abc123/review", instagramUrl: "http://www.instagram.com/thestore", facebookUrl: "https://m.facebook.com/thestore", yelpUrl: "https://www.yelp.com/biz/the-store" })).status, 200);
  assert.deepEqual([getStoreSettings().reviewUrl, getStoreSettings().instagramUrl, getStoreSettings().facebookUrl, getStoreSettings().yelpUrl], ["https://g.page/r/abc123/review", "https://www.instagram.com/thestore", "https://m.facebook.com/thestore", "https://www.yelp.com/biz/the-store"]);
  assert.equal((await save({ ...none, hours: "x".repeat(401) })).status, 422);
  assert.equal((await save(none)).status, 200);
  assert.deepEqual(getStoreSettings(), NO_SETTINGS);
  assert.deepEqual(factsOf(NO_SETTINGS), NO_FACTS);
});
