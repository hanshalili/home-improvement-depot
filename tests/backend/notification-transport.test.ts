import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDatabases, getDatabase } from "../../lib/server/db";
import { saveInquiry } from "../../lib/server/inquiries";
import { processNotificationOutbox } from "../../lib/server/outbox";
import { getOperationsSnapshot } from "../../lib/server/operations";
import { appointmentDays } from "../../lib/store-settings";
import { notificationConfiguration, notificationsConfigured, runWithNotificationEnvironment, sendStaffAlert, type NotificationEnvironment, type StaffEmail } from "../../lib/server/notification-transport";

const directory = mkdtempSync(join(tmpdir(), "hid-email-"));
let fixture = 0;
beforeEach(() => {
  closeDatabases();
  process.env.DATABASE_PATH = join(directory, `${++fixture}.db`);
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.CATALOG_PATH = join(directory, "catalog.json");
  process.env.APP_ORIGIN = "http://127.0.0.1:3000";
  writeFileSync(process.env.CATALOG_PATH, JSON.stringify({products:[],categories:[]}));
});
after(() => {closeDatabases();rmSync(directory,{recursive:true,force:true});});

function environment(send: (message:StaffEmail)=>Promise<unknown> = async()=>({messageId:"synthetic"})): NotificationEnvironment {
  return {NOTIFICATION_PROVIDER:"cloudflare",NOTIFICATION_FROM:"alerts@example.test",NOTIFICATION_EMAIL:"verified@example.test",APP_ORIGIN:"https://store.example.test",EMAIL:{send}};
}
function inquiry() {
  return saveInquiry({name:"PRIVATE CUSTOMER NAME",email:"private-customer@example.test",message:"Private customer project information.",type:"quote",productIds:[],consent:true},randomUUID());
}

test("Cloudflare requires an actual binding, valid sender/recipient/origin, and never silently uses Resend", async()=>{
  for(const config of [{...environment(),EMAIL:undefined},{...environment(),NOTIFICATION_EMAIL:"bad\r\nInjected: value"},{...environment(),NOTIFICATION_FROM:"missing"},{...environment(),APP_ORIGIN:"https://store.example.test/unsafe"},{...environment(),NOTIFICATION_PROVIDER:"unknown"}]){
    assert.equal(notificationsConfigured(config),false);
  }
  const saved=inquiry();
  await runWithNotificationEnvironment({...environment(),EMAIL:undefined},async()=>{
    const result=await processNotificationOutbox();
    assert.equal(result.configured,false);
    assert.equal(getOperationsSnapshot().emailConfigured,false);
  });
  assert.equal(getDatabase().prepare("SELECT attempts FROM notification_outbox WHERE inquiry_id=?").get(saved.id)?.attempts,0);
});

test("Cloudflare staff alerts name the customer in the body only, omit the rest, and mark provider acceptance using existing leases",async()=>{
  const saved=inquiry();const messages:StaffEmail[]=[];
  const env=environment(async(message)=>{messages.push(message);return {messageId:"accepted"};});
  await runWithNotificationEnvironment(env,async()=>{
    const result=await processNotificationOutbox({now:()=>Date.now()+1000});
    assert.equal(result.sent,1);assert.equal(result.configured,true);
    assert.equal(getOperationsSnapshot().emailConfigured,true);
    assert.equal((await processNotificationOutbox()).sent,0);
  });
  assert.equal(messages.length,1);
  assert.equal(messages[0].to,env.NOTIFICATION_EMAIL);
  assert.ok(messages[0].text.includes(saved.reference));
  assert.ok(messages[0].text.includes("https://store.example.test/admin"));
  for(const body of [messages[0].text,messages[0].html!])assert.ok(body.includes("PRIVATE CUSTOMER NAME"));
  assert.ok(messages[0].text.includes("Phone: not given"));
  assert.doesNotMatch(messages[0].subject,/PRIVATE/);
  assert.doesNotMatch(JSON.stringify(messages),/private-customer|Private customer project/);
  assert.equal(messages[0].headers["Message-ID"],undefined,"Cloudflare owns this header; overriding it rejects delivery");
  assert.ok(messages[0].headers["X-Notification-ID"]);
});

test("native provider failures preserve bounded retries and only allowlisted diagnostic codes",async()=>{
  const saved=inquiry();let now=Date.now()+1000;const ids:string[]=[];
  const env=environment(async(message)=>{ids.push(message.headers["X-Notification-ID"]);throw Object.assign(new Error("private-recipient@example.test token=secret"),{code:"E_RECIPIENT_NOT_ALLOWED"});});
  await runWithNotificationEnvironment(env,async()=>{
    for(let attempt=1;attempt<=5;attempt++){
      assert.equal((await processNotificationOutbox({now:()=>now})).failed,1);
      const row=getDatabase().prepare("SELECT next_attempt_at,last_error,state FROM notification_outbox WHERE inquiry_id=?").get(saved.id)!;
      assert.match(String(row.last_error),/E_RECIPIENT_NOT_ALLOWED/);
      assert.doesNotMatch(String(row.last_error),/private-recipient|token=secret/);
      now=Number(row.next_attempt_at)+1;
      if(attempt===5)assert.equal(row.state,"dead-letter");
    }
    assert.equal((await processNotificationOutbox({now:()=>now})).failed,0);
  });
  assert.equal(new Set(ids).size,1);
});

test("Resend Node adapter keeps provider idempotency while minimizing alert contents",async()=>{
  const env:NotificationEnvironment={NOTIFICATION_FROM:"alerts@example.test",NOTIFICATION_EMAIL:"verified@example.test",APP_ORIGIN:"http://127.0.0.1:3000",RESEND_API_KEY:"synthetic-not-real"};
  let calls=0;
  await runWithNotificationEnvironment(env,()=>sendStaffAlert({id:"stable-id",reference:"HID-SYNTHETIC",type:"appointment"},async(_url,options)=>{
    calls++;assert.equal(new Headers(options?.headers).get("Idempotency-Key"),"stable-id");
    const data=JSON.parse(String(options?.body));assert.deepEqual(data.to,[env.NOTIFICATION_EMAIL]);assert.ok(data.text.includes("/admin"));
    return new Response("{}",{status:200});
  }));
  assert.equal(calls,1);
});

test("concurrent native email contexts cannot cross-wire private recipients",async()=>{
  const seen:string[]=[];
  await Promise.all(["first","second"].map((name)=>runWithNotificationEnvironment({...environment(async(message)=>{await Promise.resolve();seen.push(message.to);}),NOTIFICATION_EMAIL:`${name}@example.test`},async()=>{
    await Promise.resolve();assert.equal(notificationConfiguration().environment.NOTIFICATION_EMAIL,`${name}@example.test`);
    await sendStaffAlert({id:name,reference:"HID-SYNTHETIC",type:"quote"});
  })));
  assert.deepEqual(seen.sort(),["first@example.test","second@example.test"]);
});

test("Resend preserves a single safe display-name sender while Cloudflare stays bare-mailbox only",async()=>{
  const env:NotificationEnvironment={NOTIFICATION_PROVIDER:"resend",NOTIFICATION_EMAIL:"verified@example.test",APP_ORIGIN:"https://store.example.test",RESEND_API_KEY:"synthetic-only"};
  for(const sender of ["Home Improvement Depot <alerts@example.test>",'"Home Improvement Depot, Inc." <alerts@example.test>']){
    assert.equal(notificationsConfigured({...env,NOTIFICATION_FROM:sender}),true);
    assert.equal(notificationsConfigured({...environment(),NOTIFICATION_FROM:sender}),false);
    await runWithNotificationEnvironment({...env,NOTIFICATION_FROM:sender},()=>sendStaffAlert({id:"single-sender",reference:"HID-SYNTHETIC",type:"quote"},async(_url,options)=>{
      assert.equal(JSON.parse(String(options?.body)).from,sender);
      return new Response("{}",{status:200});
    }));
  }
  for(const sender of ["Store <alerts@example.test>\r\nBcc: outsider@example.test","Store\nName <alerts@example.test>","alerts@example.test\n","alerts@example.test\r\n","Store <alerts@example.test>, Other <other@example.test>","Store, Other <alerts@example.test>","Group: alerts@example.test;",'"" <alerts@example.test>',"Store <alerts@example.test> trailing", "<alerts@example.test>"]){
    assert.equal(notificationsConfigured({...env,NOTIFICATION_FROM:sender}),false,sender);
  }
  assert.equal(notificationsConfigured({...env,NOTIFICATION_FROM:"Store <alerts@example.test>",NOTIFICATION_EMAIL:"Staff <verified@example.test>"}),false);
});

test("customer confirmations stay off until switched on, then use the customer address for every kind of request",async()=>{
  const messages:StaffEmail[]=[];
  const live={...environment(async(message)=>{messages.push(message);}),CUSTOMER_EMAIL_ADDRESS:"quotes@example.test"};
  const request=(type:string)=>saveInquiry({name:"PRIVATE CUSTOMER NAME",email:"private-customer@example.test",message:"PRIVATE project information.",type,productIds:[],consent:true},randomUUID());
  const deliver=()=>processNotificationOutbox({now:()=>Date.now()+1000});
  await runWithNotificationEnvironment(live,async()=>{request("quote");await deliver();});
  assert.deepEqual(messages.map(({to})=>to),["verified@example.test"]);
  for(const [type,words] of [["quote","quote request"],["appointment","design appointment request"],["general","message"]]){
    messages.length=0;
    await runWithNotificationEnvironment({...live,CUSTOMER_EMAILS:"true"},async()=>{request(type);await deliver();});
    const [staff,customer]=messages;
    assert.equal(messages.length,2);
    assert.equal(staff.from,"alerts@example.test");assert.equal(staff.replyTo,undefined);
    assert.equal(customer.to,"private-customer@example.test");
    assert.equal(customer.from,"quotes@example.test");assert.equal(customer.replyTo,"quotes@example.test");
    assert.ok(customer.subject.startsWith(`We received your ${words} · HID-`));
    assert.doesNotMatch(customer.subject+customer.text,/PRIVATE|undefined/);
  }
  messages.length=0;
  await runWithNotificationEnvironment({...live,CUSTOMER_EMAILS:"true",APP_ORIGIN:"http://127.0.0.1:3000"},async()=>{request("quote");await deliver();});
  assert.deepEqual(messages.map(({to})=>to),["verified@example.test","verified@example.test"],"a test site never writes to a customer");
});

test("the alert about an appointment says which day the customer asked for",async()=>{
  const seen:StaffEmail[]=[], day=appointmentDays().last;
  const request=(preferredDate?:string)=>saveInquiry({name:"Test Customer",email:"customer@example.test",message:"We would like to plan our kitchen.",type:"appointment",productIds:[],preferredDate,consent:true},randomUUID());
  await runWithNotificationEnvironment(environment(async(message)=>{seen.push(message);}),async()=>{request(day);request();await processNotificationOutbox({now:()=>Date.now()+1000});});
  const [dated,open]=seen, asked=`${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric",year:"numeric"})}`;
  assert.match(asked,/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  for(const body of [dated.text,dated.html!])assert.ok(body.includes(`Requested date: ${asked}`),body);
  for(const body of [open.text,open.html!])assert.doesNotMatch(body,/Requested date|undefined|Invalid/);
});

test("quote alerts name the products in the subject and never the customer",async()=>{
  const seen:string[]=[];
  await runWithNotificationEnvironment(environment(async({subject})=>{seen.push(subject);}),async()=>{
    for(const [type,products] of [["quote",["Gray Shaker","Sink","Handle"]],["quote",["Gray\r\nShaker"]],["quote",[]],["quote",["x".repeat(90)]],["general",[]]] as [string,string[]][])await sendStaffAlert({id:"id",reference:"HID-1",type,products});
  });
  assert.deepEqual(seen,["QUOTE REQUEST: 3 products, Gray Shaker + 2 more · HID-1","QUOTE REQUEST: Gray Shaker · HID-1","QUOTE REQUEST · HID-1",`QUOTE REQUEST: ${"x".repeat(57)}... · HID-1`,"New general request · HID-1"]);
});

test("the alert email is laid out, opens the request, and never runs what a customer typed",async()=>{
  const seen:StaffEmail[]=[];
  const order={lines:[{id:"f",code:"A001+",name:"A001+ Luxury Vinyl Plank",size:'9"W x 60"L, 9 boxes cover 271.53 sq ft',quantity:9,price:null,stock:null,wait:"",sample:false}],discountPercent:0,discountName:"",receive:"delivery" as const,address:"PRIVATE ADDRESS",job:'<img src=x onerror="alert(1)">'};
  await runWithNotificationEnvironment(environment(async(message)=>{seen.push(message);}),async()=>{
    await sendStaffAlert({id:"a",reference:"HID-20261229-ABCD1234",type:"quote",order,received:"Tue, Dec 29, 12:00 PM",dueBy:"Thu, Dec 31",contact:{name:"<b>Alex</b>",phone:"(760) 555-0100"}});
    await sendStaffAlert({id:"b",reference:"HID-20261229-ABCD1235",type:"appointment",items:["2 x Gray Shaker","1 attached file"]});
  });
  const [quote,appointment]=seen;
  for(const part of ["9 boxes","271.53 sq ft","Needs a price","Set the price for the product","Received Tue, Dec 29, 12:00 PM","Quote promised by Thu, Dec 31",'href="https://store.example.test/admin#HID-20261229-ABCD1234"'])assert.ok(quote.html!.includes(part),part);
  assert.ok(quote.text.includes("https://store.example.test/admin#HID-20261229-ABCD1234"));
  assert.ok(quote.text.includes("9 boxes of A001+ Luxury Vinyl Plank\n"));
  assert.ok(quote.html!.includes('href="tel:7605550100"'));
  assert.ok(quote.text.includes("Customer: <b>Alex</b>\nPhone: (760) 555-0100"));
  assert.doesNotMatch(quote.html!,/<img|<b>/);
  assert.doesNotMatch(quote.html!+quote.text,/PRIVATE ADDRESS/);
  for(const body of [appointment.html!,appointment.text])for(const part of ["New design appointment request","2 x Gray Shaker","1 attached file"])assert.ok(body.includes(part),part);
});
