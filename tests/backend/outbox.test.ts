import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { createSession, upsertOwner } from "../../lib/server/auth";
import { ApiError } from "../../lib/server/errors";
import { saveInquiry } from "../../lib/server/inquiries";
import { getNotificationForInquiry, getNotificationQueueStats } from "../../lib/server/notification-state";
import { processNotificationOutbox, retryNotification } from "../../lib/server/outbox";
import { POST as retryRoute } from "../../app/api/admin/inquiries/[id]/notification/route";

const temporary = mkdtempSync(join(tmpdir(),"hidepot-outbox-"));
const origin = "http://127.0.0.1:3000";
let fixture = 0;
let now = 0;

beforeEach(() => {
  closeDatabases();
  const number = ++fixture;
  process.env.DATABASE_PATH = join(temporary,`${number}.db`);
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.CATALOG_PATH = join(temporary,"catalog.json");
  process.env.APP_ORIGIN = origin;
  writeFileSync(process.env.CATALOG_PATH,JSON.stringify({products:[],categories:[],collectedAt:new Date().toISOString(),sourceSite:"https://www.hidepot.net"}));
  delete process.env.RESEND_API_KEY;
  delete process.env.NOTIFICATION_FROM;
  delete process.env.NOTIFICATION_EMAIL;
  now = Date.now()+1000;
});

after(() => {closeDatabases();rmSync(temporary,{recursive:true,force:true});});

function inquiry() {
  return saveInquiry({name:"Outbox Test",email:"synthetic@example.test",message:"Synthetic notification recovery test.",type:"quote",productIds:[],consent:true},randomUUID());
}

function owner() { return upsertOwner("owner@example.test",randomBytes(24).toString("base64url")); }

function provider() {
  process.env.RESEND_API_KEY = "synthetic-provider-key";
  process.env.NOTIFICATION_FROM = "showroom@example.test";
  process.env.NOTIFICATION_EMAIL = "staff@example.test";
}

function row(inquiryId: string) {
  return getDatabase().prepare("SELECT * FROM notification_outbox WHERE inquiry_id=?").get(inquiryId) as {id:string;state:string;attempts:number;total_attempts:number;retry_cycle:number;next_attempt_at:number;lease_token:string|null;lease_expires_at:number|null;last_error:string|null};
}

function failPermanently(inquiryId: string) {
  getDatabase().prepare("UPDATE notification_outbox SET state='dead-letter',attempts=5,total_attempts=MAX(total_attempts,5),lease_token=NULL,lease_expires_at=NULL WHERE inquiry_id=?").run(inquiryId);
}

function request(inquiryId: string, cookie?: string, key=randomUUID(), requestOrigin=origin, body: unknown={}) {
  return new Request(`${origin}/api/admin/inquiries/${inquiryId}/notification`,{
    method:"POST",headers:{origin:requestOrigin,"content-type":"application/json","idempotency-key":key,...(cookie?{cookie}:{})},body:JSON.stringify(body),
  });
}

test("an expired fifth claim becomes an actionable dead letter even without a provider",async () => {
  const saved = inquiry();
  getDatabase().prepare("UPDATE notification_outbox SET state='sending',attempts=5,total_attempts=5,lease_token='stopped-worker',lease_expires_at=?,next_attempt_at=? WHERE inquiry_id=?").run(now-1,now-1,saved.id);
  let calls = 0;
  const result = await processNotificationOutbox({now:()=>now,fetch:async()=>{calls++;return new Response("{}",{status:200});}});
  assert.equal(result.configured,false);
  assert.equal(calls,0);
  assert.equal(row(saved.id).state,"dead-letter");
  assert.equal(result.recovered,1);
  assert.equal(result.queue.deadLetter,1);
  assert.equal(result.pending,0);
  assert.equal(result.attentionRequired,true);
  assert.equal(getNotificationForInquiry(saved.id,now)?.retryable,true);
});

test("provider failures back off, keep one deduplication key, and stop after five attempts",async () => {
  const saved = inquiry();
  provider();
  const keys: string[] = [];
  const rejected: typeof fetch = async (_url,options) => {
    keys.push(new Headers(options?.headers).get("idempotency-key")!);
    return new Response("unrecorded provider details",{status:503});
  };
  for (let attempt=1; attempt<=5; attempt++) {
    const result = await processNotificationOutbox({now:()=>now,fetch:rejected});
    assert.equal(result.failed,1);
    assert.equal(row(saved.id).attempts,attempt);
    assert.ok(!row(saved.id).last_error?.includes("unrecorded"));
    if (attempt<5) {
      assert.equal(row(saved.id).state,"failed");
      const waiting = await processNotificationOutbox({now:()=>now,fetch:rejected});
      assert.equal(waiting.failed,0);
      assert.equal(keys.length,attempt);
      now = row(saved.id).next_attempt_at;
    }
  }
  assert.equal(row(saved.id).state,"dead-letter");
  assert.equal(new Set(keys).size,1);
  assert.equal(keys[0],row(saved.id).id);
  now += 24*60*60*1000;
  assert.equal((await processNotificationOutbox({now:()=>now,fetch:rejected})).failed,0);
  assert.equal(keys.length,5);
});

test("a timeout schedules recovery and a later successful attempt means provider acceptance",async () => {
  const saved = inquiry();
  provider();
  const timedOut: typeof fetch = async()=>{throw new DOMException("Synthetic timeout","TimeoutError");};
  await processNotificationOutbox({now:()=>now,fetch:timedOut});
  assert.equal(row(saved.id).state,"failed");
  now = row(saved.id).next_attempt_at;
  const accepted = await processNotificationOutbox({now:()=>now,fetch:async()=>new Response("{}",{status:200})});
  assert.equal(accepted.sent,1);
  assert.equal(accepted.queue.accepted,1);
  assert.equal(row(saved.id).state,"sent");
  assert.equal(row(saved.id).attempts,2);
});

test("an expired lower-attempt lease is reclaimed with a new token",async () => {
  const saved = inquiry();
  provider();
  getDatabase().prepare("UPDATE notification_outbox SET state='sending',attempts=2,total_attempts=2,lease_token='old-token',lease_expires_at=?,next_attempt_at=? WHERE inquiry_id=?").run(now-1,now-1,saved.id);
  let seenToken: string|null = null;
  const result = await processNotificationOutbox({now:()=>now,fetch:async()=>{seenToken=row(saved.id).lease_token;return new Response("{}",{status:200});}});
  assert.equal(result.recovered,1);
  assert.equal(result.sent,1);
  assert.ok(seenToken && seenToken!=="old-token");
  assert.equal(row(saved.id).total_attempts,3);
});

for (const oldResult of ["success","failure"] as const) {
  test(`a late worker ${oldResult} cannot overwrite the replacement worker's result`,async () => {
    const saved = inquiry();
    provider();
    let resolveOld!: (response: Response) => void;
    let rejectOld!: (error: Error) => void;
    const delayed = new Promise<Response>((resolve,reject)=>{resolveOld=resolve;rejectOld=reject;});
    const first = processNotificationOutbox({now:()=>now,fetch:async()=>delayed,batchSize:1});
    const oldToken = row(saved.id).lease_token;
    now += 10*60*1000+1;
    const replacement = await processNotificationOutbox({now:()=>now,fetch:async()=>new Response("{}",{status:oldResult==="success"?503:200}),batchSize:1});
    assert.equal(row(saved.id).state,oldResult==="success"?"failed":"sent");
    assert.notEqual(row(saved.id).lease_token,oldToken);
    if (oldResult==="success") resolveOld(new Response("{}",{status:200}));
    else rejectOld(new Error("Synthetic abandoned-worker response"));
    const stale = await first;
    assert.equal(stale.staleCompletions,1);
    assert.equal(stale.sent,0);
    assert.equal(row(saved.id).state,oldResult==="success"?"failed":"sent");
    assert.equal(replacement.failed,oldResult==="success"?1:0);
  });
}

test("owner retry is authenticated, same-origin, idempotent, audited, and never sends by itself",async () => {
  const saved = inquiry();
  failPermanently(saved.id);
  const params = {params:Promise.resolve({id:saved.id})};
  assert.equal((await retryRoute(request(saved.id),params)).status,401);
  const signedIn = owner();
  const cookie = `hid_owner=${createSession(signedIn.id)}`;
  assert.equal((await retryRoute(request(saved.id,cookie,randomUUID(),"https://foreign.example"),params)).status,403);
  assert.equal((await retryRoute(request(saved.id,cookie,randomUUID(),origin,{extra:true}),params)).status,422);
  const key = randomUUID();
  const first = await retryRoute(request(saved.id,cookie,key),params);
  assert.equal(first.status,200);
  const body = await first.json();
  assert.equal(body.notification.state,"pending");
  assert.equal(body.notification.attempts,0);
  assert.equal(body.notification.totalAttempts,5);
  assert.equal(body.notification.retryCycle,1);
  const replay = await retryRoute(request(saved.id,cookie,key),params);
  assert.equal(replay.status,200);
  assert.equal((await replay.json()).replayed,true);
  assert.equal(row(saved.id).retry_cycle,1);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='notification.retry'").get() as {count:number}).count,1);
  assert.equal((await retryRoute(request(saved.id,cookie),params)).status,409);
  assert.equal(row(saved.id).total_attempts,5);
});

test("manual recovery is bounded per notification and retains the provider deduplication key",async () => {
  const saved = inquiry();
  const signedIn = owner();
  const notificationId = row(saved.id).id;
  for (let cycle=1; cycle<=3; cycle++) {
    failPermanently(saved.id);
    assert.equal(retryNotification(saved.id,signedIn.id,randomUUID(),now).notification.retryCycle,cycle);
    assert.equal(row(saved.id).id,notificationId);
  }
  failPermanently(saved.id);
  assert.equal(getNotificationForInquiry(saved.id,now)?.retryable,false);
  assert.throws(()=>retryNotification(saved.id,signedIn.id,randomUUID(),now),(error)=>error instanceof ApiError&&error.status===429);
  now += 60*60*1000+1;
  assert.equal(retryNotification(saved.id,signedIn.id,randomUUID(),now).notification.retryCycle,4);
  const other = inquiry();
  failPermanently(other.id);
  const reused = randomUUID();
  failPermanently(saved.id);
  retryNotification(saved.id,signedIn.id,reused,now);
  assert.throws(()=>retryNotification(other.id,signedIn.id,reused,now),(error)=>error instanceof ApiError&&error.status===409);
});

test("queue monitoring separates waiting work, active leases, stalls, dead letters, and accepted messages",() => {
  const fixtures = Array.from({length:6},()=>inquiry());
  const db = getDatabase();
  db.prepare("UPDATE notification_outbox SET state='failed',attempts=1 WHERE inquiry_id=?").run(fixtures[1].id);
  db.prepare("UPDATE notification_outbox SET state='sending',attempts=1,lease_expires_at=? WHERE inquiry_id=?").run(now+1000,fixtures[2].id);
  db.prepare("UPDATE notification_outbox SET state='sending',attempts=1,lease_expires_at=? WHERE inquiry_id=?").run(now-1,fixtures[3].id);
  failPermanently(fixtures[4].id);
  db.prepare("UPDATE notification_outbox SET state='sent' WHERE inquiry_id=?").run(fixtures[5].id);
  assert.deepEqual(getNotificationQueueStats(now),{queued:2,inFlight:1,stalled:1,deadLetter:1,accepted:1,total:6});
});

test("the v1 migration preserves records and recovers exhausted legacy notifications",() => {
  closeDatabases();
  const filename = join(temporary,"legacy-v1.db");
  const legacy = new DatabaseSync(filename);
  legacy.exec(`CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES(1,1);
    CREATE TABLE owners(id TEXT PRIMARY KEY);
    CREATE TABLE inquiries(id TEXT PRIMARY KEY,encrypted_payload TEXT NOT NULL);
    INSERT INTO inquiries VALUES('legacy-inquiry','unchanged ciphertext');
    CREATE TABLE notification_outbox(id TEXT PRIMARY KEY,inquiry_id TEXT NOT NULL REFERENCES inquiries(id),state TEXT NOT NULL,attempts INTEGER NOT NULL,next_attempt_at INTEGER NOT NULL,last_error TEXT,created_at INTEGER NOT NULL,sent_at INTEGER);
    INSERT INTO notification_outbox VALUES('legacy-notice','legacy-inquiry','sending',5,0,NULL,1,NULL);`);
  legacy.close();
  process.env.DATABASE_PATH = filename;
  const db = getDatabase();
  assert.deepEqual(db.prepare("SELECT version FROM schema_migrations ORDER BY version").all().map((value)=>Number(value.version)),[1,2,3,4,5,6,7,8]);
  assert.equal(db.prepare("SELECT encrypted_payload FROM inquiries").get()?.encrypted_payload,"unchanged ciphertext");
  const migrated = db.prepare("SELECT * FROM notification_outbox").get();
  assert.equal(migrated?.state,"dead-letter");
  assert.equal(migrated?.total_attempts,5);
  assert.equal(migrated?.retry_cycle,0);
  closeDatabases();
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS count FROM notification_outbox").get()?.count,1);
});

test("concurrent processes initialize one fresh database without racing migrations",async () => {
  closeDatabases();
  const filename = join(temporary,"concurrent-start.db");
  const source = "const {getDatabase,closeDatabases}=require('./lib/server/db.ts');const db=getDatabase();if(db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get().version!==8)process.exitCode=1;closeDatabases();";
  await Promise.all(Array.from({length:3},()=>new Promise<void>((resolve,reject)=>{
    const child = spawn(process.execPath,["--import","tsx","-e",source],{cwd:process.cwd(),env:{...process.env,DATABASE_PATH:filename},stdio:["ignore","ignore","pipe"]});
    let errors="";
    child.stderr.on("data",(chunk)=>{errors+=chunk.toString();});
    child.on("error",reject);
    child.on("exit",(code)=>code===0?resolve():reject(new Error(`Concurrent database startup failed: ${errors}`)));
  })));
  process.env.DATABASE_PATH = filename;
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS count FROM schema_migrations").get()?.count,8);
});
