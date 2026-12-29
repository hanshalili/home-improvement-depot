import assert from "node:assert/strict";
import { test } from "node:test";
import { BACKUP_OVERDUE_MS, BACKUP_REMINDER_MS, decide, DOWN_REMINDER_MS, EMPTY_STATE, findProblem, recordSent, type WatchState } from "../../monitor/watch";

const site = "https://fixture.invalid";
const step = (state: WatchState, now: number, problem: string | null, backup: number | null = null) => {
  const result = decide(state, now, problem, backup, site);
  let next = result.state;
  for (const email of result.emails) next = recordSent(next, email.kind, now);
  return { state: next, subjects: result.emails.map(email => email.subject), undelivered: result.state };
};
const start = Date.UTC(2026, 11, 29, 20);
const five = 5 * 60 * 1000;

test("warns on the second failed check, reminds later and reports recovery once", () => {
  let result = step(EMPTY_STATE, start, "down");
  assert.deepEqual(result.subjects, []);
  result = step(result.state, start + five, "down");
  assert.deepEqual(result.subjects, ["Your website is down"]);
  const down = result.state;
  result = step(down, start + 2 * five, "down");
  assert.deepEqual(result.subjects, []);
  assert.deepEqual(result.state, down, "a continuing outage must not write storage on every check");
  result = step(down, start + five + DOWN_REMINDER_MS, "down");
  assert.deepEqual(result.subjects, ["Your website is still down"]);
  result = step(result.state, start + 2 * DOWN_REMINDER_MS, null);
  assert.deepEqual(result.subjects, ["Your website is working again"]);
  assert.deepEqual(result.state, EMPTY_STATE);
  assert.deepEqual(step(result.state, start + 3 * DOWN_REMINDER_MS, null).subjects, []);
});

test("a single failed check stays quiet and an unsent warning is tried again", () => {
  const blip = step(EMPTY_STATE, start, "down");
  assert.deepEqual(step(blip.state, start + five, null), { state: EMPTY_STATE, subjects: [], undelivered: EMPTY_STATE });
  const unsent = step(blip.state, start + five, "down").undelivered;
  assert.deepEqual(step(unsent, start + 2 * five, "down").subjects, ["Your website is down"]);
});

test("an overdue backup warns once a day and clears after a new backup", () => {
  assert.deepEqual(step(EMPTY_STATE, start, null, null).subjects, []);
  assert.deepEqual(step(EMPTY_STATE, start, null, start - BACKUP_OVERDUE_MS).subjects, []);
  const old = start - BACKUP_OVERDUE_MS - 1;
  const first = step(EMPTY_STATE, start, null, old);
  assert.deepEqual(first.subjects, ["Your website backup is overdue"]);
  assert.deepEqual(step(first.state, start + five, null, old).subjects, []);
  assert.deepEqual(step(first.state, start + BACKUP_REMINDER_MS, null, old).subjects, ["Your website backup is overdue"]);
  assert.deepEqual(step(first.state, start + five, null, start).state, EMPTY_STATE);
});

test("the check covers the home page and the customer request system", async () => {
  const answer = (page: Response, health: Response) => (async (url: string) => String(url).endsWith("/api/health") ? health : page) as unknown as typeof fetch;
  const good = () => new Response("<title>Home Improvement Depot</title>");
  assert.equal(await findProblem(site, answer(good(), Response.json({ status: "ok" }))), null);
  assert.match(await findProblem(site, answer(new Response("", { status: 503 }), Response.json({ status: "ok" }))) || "", /error 503/);
  assert.match(await findProblem(site, answer(new Response("parked"), Response.json({ status: "ok" }))) || "", /content was missing/);
  assert.match(await findProblem(site, answer(good(), Response.json({ status: "unavailable" }, { status: 503 }))) || "", /request system is not working/);
  assert.match(await findProblem(site, (async () => { throw new Error("offline"); }) as unknown as typeof fetch) || "", /did not answer/);
});
