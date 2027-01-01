import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { parseEnv } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { ApiError } from "../../lib/server/errors";
import { authenticateOwner, createSession, getSessionOwner, upsertOwner } from "../../lib/server/auth";
import { getVisibilityMap, readPublishedProducts } from "../../lib/server/catalog";
import {getInquiry, listInquiries, saveInquiry, validateInquiry } from "../../lib/server/inquiries";
import { assertSameOrigin, consumeRateLimit, readJson, requestBucket } from "../../lib/server/security";
import { processNotificationOutbox } from "../../lib/server/outbox";
import { appointmentDays } from "../../lib/store-settings";
import { configureOwner } from "../../lib/server/setup";
import { issueVisitorToken, VISITOR_COOKIE } from "../../lib/server/visitor";
import { POST as submitInquiry } from "../../app/api/inquiries/route";
import { POST as login } from "../../app/api/admin/login/route";
import { POST as logout } from "../../app/api/admin/logout/route";
import { GET as readOwnerInquiries } from "../../app/api/admin/inquiries/route";
import { PATCH as updateInquiry } from "../../app/api/admin/inquiries/[id]/route";
import { PATCH as updateProduct } from "../../app/api/admin/products/[id]/route";

let temporary="";
let visitorToken="";
const origin="http://127.0.0.1:3000";
const email="owner@example.test";
const password=randomBytes(24).toString("base64url");
const base={name:"Test Homeowner",email:"homeowner@example.test",phone:"760-555-0100",message:"We are planning a kitchen renovation and would like a design consultation.",type:"quote" as const,productIds:["cabinet-white"],consent:true,website:""};
function request(path:string,method="POST",body?:unknown,extra:Record<string,string>={}){
  const cookie=`${VISITOR_COOKIE}=${visitorToken}${extra.Cookie ? `; ${extra.Cookie}` : ""}`;
  return new Request(`${origin}${path}`,{method,headers:{Origin:origin,"Content-Type":"application/json",...extra,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
}
async function signedInCookie(){
  const response=await login(request("/api/admin/login","POST",{email,password}));
  assert.equal(response.status,200);
  const header=response.headers.get("set-cookie") || "";
  assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=strict/i);
  return header.split(";")[0];
}

before(()=>{
  temporary=mkdtempSync(join(tmpdir(),"hidepot-backend-"));
  process.env.DATABASE_PATH=join(temporary,"test.db");
  process.env.DATA_ENCRYPTION_KEY=randomBytes(32).toString("hex");
  process.env.CATALOG_PATH=join(temporary,"catalog.json");
  process.env.APP_ORIGIN=origin;
  process.env.TRUST_PROXY="false";
  visitorToken=issueVisitorToken();
  delete process.env.RESEND_API_KEY;
  delete process.env.NOTIFICATION_FROM;
  delete process.env.NOTIFICATION_EMAIL;
  writeFileSync(process.env.CATALOG_PATH,JSON.stringify({categories:[],products:[{id:"cabinet-white",slug:"white-cabinet",name:"White Shaker",category:"cabinets",categoryName:"Cabinets",description:"Source cabinet",images:["/media/cabinet.jpg"],specifications:[],sourceUrl:"https://www.hidepot.net/cabinets"},{id:"cabinet-oak",slug:"oak-cabinet",name:"Oak Shaker",category:"cabinets",categoryName:"Cabinets",description:"Source cabinet",images:["/media/oak.jpg"],specifications:[],sourceUrl:"https://www.hidepot.net/cabinets"}],collectedAt:new Date().toISOString(),sourceSite:"https://www.hidepot.net"}));
  upsertOwner(email,password);
});
after(()=>{closeDatabases();rmSync(temporary,{recursive:true,force:true});});

test("quantities and project details are stored privately and shown to the owner",async()=>{
  const project={room:"Kitchen",size:"10 x 12 feet",timeline:"Just planning"};
  const before=(getDatabase().prepare("SELECT COUNT(*) AS count FROM inquiries").get() as {count:number}).count;
  const saved=saveInquiry({...base,productIds:["cabinet-white","cabinet-oak"],quantities:{"cabinet-white":12,"not-selected":4},project},randomUUID());
  const detail=getInquiry(saved.id)!;
  assert.deepEqual(Object.fromEntries(detail.items.map((item)=>[item.id,item.quantity])),{"cabinet-white":12,"cabinet-oak":1});
  assert.deepEqual(detail.project,project);
  assert.ok(!JSON.stringify(getDatabase().prepare("SELECT * FROM inquiries WHERE id=?").get(saved.id)).includes("10 x 12 feet"));
  for(const quantity of [0,-1,1.5,1000]) assert.throws(()=>saveInquiry({...base,quantities:{"cabinet-white":quantity}},randomUUID()),(error)=>error instanceof ApiError&&error.status===422);
  getDatabase().prepare("DELETE FROM inquiries WHERE id=?").run(saved.id);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM inquiries").get() as {count:number}).count,before);
});

test("customer requests persist atomically, encrypt contact data, and replay without duplicate notifications",async()=>{
  const key=randomUUID();
  const response=await submitInquiry(request("/api/inquiries","POST",{...base,productIds:["cabinet-white","cabinet-white"]},{"Idempotency-Key":key}));
  assert.equal(response.status,201);
  const first=await response.json();
  assert.match(first.reference,/^HID-/);
  const replay=await submitInquiry(request("/api/inquiries","POST",{...base,productIds:["cabinet-white","cabinet-white"]},{"Idempotency-Key":key}));
  assert.equal(replay.status,200);assert.equal((await replay.json()).id,first.id);
  const changed=await submitInquiry(request("/api/inquiries","POST",{...base,message:"A different project for the same submission key."},{"Idempotency-Key":key}));
  assert.equal(changed.status,409);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM inquiries").get() as {count:number}).count,1);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM notification_outbox").get() as {count:number}).count,1);
  const raw=getDatabase().prepare("SELECT * FROM inquiries").get();
  assert.ok(!JSON.stringify(raw).includes(base.email));assert.ok(!JSON.stringify(raw).includes(base.message));
  assert.equal(listInquiries()[0].email,base.email);assert.equal(listInquiries()[0].items.length,1);
  assert.equal(Object.getPrototypeOf(listInquiries()[0]),Object.prototype);
  assert.equal(Object.getPrototypeOf(listInquiries()[0].items[0]),Object.prototype);
});

test("inquiries survive a database connection restart",()=>{
  const reference=listInquiries()[0].reference;
  closeDatabases();
  assert.equal(listInquiries()[0].reference,reference);
  assert.equal(listInquiries()[0].message,base.message);
});

test("simultaneous duplicate submissions create exactly one durable request",async()=>{
  const key=randomUUID();
  const beforeCount=listInquiries().length;
  const responses=await Promise.all(Array.from({length:3},()=>submitInquiry(request("/api/inquiries","POST",base,{"Idempotency-Key":key}))));
  const ids=await Promise.all(responses.map(async(response)=>{assert.ok([200,201].includes(response.status));return (await response.json()).id;}));
  assert.equal(new Set(ids).size,1);assert.equal(listInquiries().length,beforeCount+1);
});

test("a request sent in the evening carries the store's date, and every day the form offers is accepted",(t)=>{
  // 9:30 PM on December 30 in El Centro is already December 31 on the server's clock.
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-31T05:30:00Z")});
  assert.match(saveInquiry(base,randomUUID()).reference,/^HID-20261230-[A-F0-9]{8}$/);
  const {first,last}=appointmentDays(), asked=(preferredDate:string)=>{try{return validateInquiry({...base,type:"appointment",preferredDate}).preferredDate;}catch(error){assert.ok(error instanceof ApiError&&error.status===422);return "refused";}};
  assert.deepEqual([first,last].map(asked),["2026-12-30","2027-12-30"]);
  assert.deepEqual(["2026-12-29","2027-12-31","2027-02-29"].map(asked),["refused","refused","refused"]);
});

test("validation rejects missing consent, impossible dates, unknown products, and oversized selection",()=>{
  assert.throws(()=>validateInquiry({...base,consent:false}),(error)=>error instanceof ApiError&&error.status===422);
  assert.throws(()=>validateInquiry({...base,type:"appointment",preferredDate:"2030-02-30"}),(error)=>error instanceof ApiError&&error.status===422);
  assert.throws(()=>saveInquiry({...base,productIds:["unknown-product"]},randomUUID()),(error)=>error instanceof ApiError&&error.status===422);
  assert.throws(()=>validateInquiry({...base,productIds:Array.from({length:31},(_,i)=>`id-${i}`)}),(error)=>error instanceof ApiError&&error.status===422);
  assert.throws(()=>saveInquiry(base,"invalid"),(error)=>error instanceof ApiError&&error.status===400);
});

test("honeypot requests do not create customer records",()=>{
  const count=listInquiries().length;
  saveInquiry({...base,website:"https://spam.example.test"},randomUUID());
  assert.equal(listInquiries().length,count);
});

test("private inquiry reads and owner mutations require an active owner session",async()=>{
  assert.equal((await readOwnerInquiries(request("/api/admin/inquiries","GET"))).status,401);
  const inquiry=listInquiries()[0];
  assert.equal((await updateInquiry(request(`/api/admin/inquiries/${inquiry.id}`,"PATCH",{status:"completed"}),{params:Promise.resolve({id:inquiry.id})})).status,401);
  assert.equal((await updateProduct(request("/api/admin/products/cabinet-oak","PATCH",{published:false}),{params:Promise.resolve({id:"cabinet-oak"})})).status,401);
});

test("owner sign-in, status changes, visibility enforcement, audit, and logout work together",async()=>{
  const cookie=await signedInCookie();
  const response=await readOwnerInquiries(request("/api/admin/inquiries","GET",undefined,{Cookie:cookie}));
  assert.equal(response.status,200);assert.match(response.headers.get("cache-control")||"",/no-store/);
  const inquiry=(await response.json()).inquiries[0];
  const update=await updateInquiry(request(`/api/admin/inquiries/${inquiry.id}`,"PATCH",{status:"contacted"},{Cookie:cookie}),{params:Promise.resolve({id:inquiry.id})});
  assert.equal(update.status,200);assert.equal(listInquiries().find((item)=>item.id===inquiry.id)?.status,"contacted");
  const hidden=await updateProduct(request("/api/admin/products/cabinet-oak","PATCH",{published:false},{Cookie:cookie}),{params:Promise.resolve({id:"cabinet-oak"})});
  assert.equal(hidden.status,200);assert.equal(getVisibilityMap()["cabinet-oak"],false);
  assert.equal(readPublishedProducts().some((item)=>item.id==="cabinet-oak"),false);
  assert.throws(()=>saveInquiry({...base,productIds:["cabinet-oak"]},randomUUID()),(error)=>error instanceof ApiError&&error.status===422);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM audit_events").get() as {count:number}).count,2);
  assert.equal((await logout(request("/api/admin/logout","POST",undefined,{Cookie:cookie}))).status,200);
  assert.equal((await readOwnerInquiries(request("/api/admin/inquiries","GET",undefined,{Cookie:cookie}))).status,401);
});

test("sessions expire and password rotation invalidates previously issued sessions",()=>{
  const owner=upsertOwner("rotation@example.test",password);
  const expired=createSession(owner.id,Date.now()-13*60*60*1000);
  assert.equal(getSessionOwner(expired),null);
  const token=createSession(owner.id);assert.equal(getSessionOwner(token)?.id,owner.id);
  assert.equal(Object.getPrototypeOf(getSessionOwner(token)),Object.prototype);
  upsertOwner(owner.email,randomBytes(24).toString("base64url"));assert.equal(getSessionOwner(token),null);
});

test("cross-origin and missing-origin mutations are rejected before processing",async()=>{
  assert.throws(()=>assertSameOrigin(new Request(`${origin}/api/inquiries`,{method:"POST"})),(error)=>error instanceof ApiError&&error.status===403);
  const response=await submitInquiry(request("/api/inquiries","POST",base,{Origin:"https://other.example","Idempotency-Key":randomUUID()}));
  assert.equal(response.status,403);
});

test("request size limits are enforced on actual bytes and malformed JSON gets a safe error",async()=>{
  const oversized=new Request(`${origin}/api/inquiries`,{method:"POST",headers:{"Content-Type":"application/json"},body:"x".repeat(100)});
  await assert.rejects(()=>readJson(oversized,20),(error)=>error instanceof ApiError&&error.status===413);
  const malformed=new Request(`${origin}/api/inquiries`,{method:"POST",headers:{"Content-Type":"application/json"},body:"{"});
  await assert.rejects(()=>readJson(malformed),(error)=>error instanceof ApiError&&error.status===400);
});

test("rate limits persist and forwarded IP headers do not bypass limits unless a trusted proxy is configured",()=>{
  const now=Date.now();consumeRateLimit("test-limiter",2,60_000,now);consumeRateLimit("test-limiter",2,60_000,now);
  closeDatabases();
  assert.throws(()=>consumeRateLimit("test-limiter",2,60_000,now),(error)=>error instanceof ApiError&&error.status===429);
  consumeRateLimit("test-limiter",2,60_000,now+60_001);
  const one=request("/api/inquiries","POST",base,{"x-forwarded-for":"192.0.2.1"});
  const two=request("/api/inquiries","POST",base,{"x-forwarded-for":"192.0.2.2"});
  assert.equal(requestBucket(one,"test"),requestBucket(two,"test"));
  const differentVisitor=new Request(`${origin}/api/inquiries`,{headers:{Cookie:`${VISITOR_COOKIE}=${issueVisitorToken()}`}});
  assert.notEqual(requestBucket(one,"test"),requestBucket(differentVisitor,"test"));
});

test("unconfigured notification delivery stays queued and never claims a sent email",async()=>{
  const result=await processNotificationOutbox();
  assert.equal(result.configured,false);assert.equal(result.sent,0);assert.ok(result.pending>0);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS count FROM notification_outbox WHERE state='sent'").get() as {count:number}).count,0);
});

test("owner setup preserves the preexisting local key, exact password, and private file modes",()=>{
  const names=["DATABASE_PATH","DATA_ENCRYPTION_KEY","LOCAL_KEY_PATH","SETUP_ENV_PATH","SETUP_CREDENTIALS_PATH","ADMIN_EMAIL","ADMIN_PASSWORD","ADMIN_PASSWORD_BASE64"];
  const saved=Object.fromEntries(names.map((name)=>[name,process.env[name]]));
  const symbolicPassword="owner '$&' and \"quoted\" # password \\ with backtick `";
  try{
    closeDatabases();
    process.env.DATABASE_PATH=join(temporary,"recovery.db");
    process.env.LOCAL_KEY_PATH=join(temporary,"old-data-key");
    process.env.SETUP_ENV_PATH=join(temporary,"setup.env");
    process.env.SETUP_CREDENTIALS_PATH=join(temporary,"credentials.txt");
    process.env.ADMIN_EMAIL="recovery@example.test";
    process.env.ADMIN_PASSWORD=symbolicPassword;
    delete process.env.DATA_ENCRYPTION_KEY;delete process.env.ADMIN_PASSWORD_BASE64;
    const inquiry=saveInquiry(base,randomUUID());
    writeFileSync(process.env.SETUP_ENV_PATH,"# copied configuration\n",{mode:0o644});
    writeFileSync(process.env.SETUP_CREDENTIALS_PATH,"old file",{mode:0o644});
    configureOwner();
    assert.equal(listInquiries()[0].id,inquiry.id);assert.equal(listInquiries()[0].email,base.email);
    const parsed=parseEnv(readFileSync(process.env.SETUP_ENV_PATH,"utf8"));
    const decoded=Buffer.from(parsed.ADMIN_PASSWORD_BASE64 || "","base64").toString("utf8");
    assert.equal(decoded,symbolicPassword);assert.equal(authenticateOwner("recovery@example.test",decoded).email,"recovery@example.test");
    assert.equal(statSync(process.env.SETUP_ENV_PATH).mode&0o777,0o600);
    assert.equal(statSync(process.env.SETUP_CREDENTIALS_PATH).mode&0o777,0o600);
    const before=readFileSync(process.env.SETUP_ENV_PATH,"utf8");
    process.env.DATA_ENCRYPTION_KEY=randomBytes(32).toString("hex");
    assert.throws(()=>configureOwner(),/configured key cannot read existing inquiries/);
    assert.equal(readFileSync(process.env.SETUP_ENV_PATH,"utf8"),before);
  }finally{
    closeDatabases();
    for(const name of names){if(saved[name]===undefined)delete process.env[name];else process.env[name]=saved[name];}
  }
});

test("repeated failed sign-ins are throttled without exposing account existence",async()=>{
  let status=0;
  for(let i=0;i<9;i++){
    const response=await login(request("/api/admin/login","POST",{email:"unknown@example.test",password:"incorrect-password"}));
    status=response.status;
    if(i<8)assert.equal(status,401);
  }
  assert.equal(status,429);
});
