import assert from "node:assert/strict";
import { after,beforeEach,test } from "node:test";
import { mkdtempSync,rmSync,writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes,randomUUID } from "node:crypto";
import Stripe from "stripe";
import { closeDatabases,getDatabase } from "../../lib/server/db";
import { upsertOwner,createSession } from "../../lib/server/auth";
import { saveInquiry } from "../../lib/server/inquiries";
import { ApiError } from "../../lib/server/errors";
import { issueVisitorToken } from "../../lib/server/visitor";
import { createPaymentQuote,createQuoteCheckout,listPaymentQuotes,paymentsConfiguration,processPaymentWebhook,publicPaymentQuote,revokePaymentQuote } from "../../lib/server/payments";
import { POST as createRoute,DELETE as revokeRoute,GET as listRoute } from "../../app/api/admin/inquiries/[id]/payment/route";
import { POST as checkoutRoute } from "../../app/api/payments/checkout/route";
import { POST as webhookRoute } from "../../app/api/payments/webhook/route";

const temporary=mkdtempSync(join(tmpdir(),"hidepot-payment-"));
const origin="http://127.0.0.1:3000",webhookSecret="whsec_synthetic_test_only";
let fixture=0;
let inquiryId:string,ownerId:string,cookie:string;
const details={amountCents:12500,purpose:"deposit" as const,description:"Approved kitchen cabinetry deposit",expiresInDays:7};
beforeEach(()=>{
  closeDatabases();
  Object.assign(process.env,{NODE_ENV:"test",DATABASE_PATH:join(temporary,`${++fixture}.db`),DATA_ENCRYPTION_KEY:randomBytes(32).toString("hex"),CATALOG_PATH:join(temporary,"catalog.json"),APP_ORIGIN:origin,TRUST_PROXY:"false",STRIPE_MODE:"test"});
  delete process.env.TRUSTED_IP_HEADER;delete process.env.PAYMENTS_ENABLED;delete process.env.STRIPE_SECRET_KEY;delete process.env.STRIPE_WEBHOOK_SECRET;delete process.env.PAYMENTS_LIVE_APPROVED;
  writeFileSync(process.env.CATALOG_PATH!,JSON.stringify({categories:[],products:[],collectedAt:new Date().toISOString(),sourceSite:"https://www.hidepot.net"}));
  ownerId=upsertOwner("payment-owner@example.test",randomBytes(24).toString("base64url")).id;
  inquiryId=saveInquiry({name:"Payment Test",email:"synthetic@example.test",message:"Synthetic approved project quotation.",type:"quote",productIds:[],consent:true},randomUUID()).id;
  cookie=`hid_owner=${createSession(ownerId)}; hid_visitor=${issueVisitorToken()}`;
});
after(()=>{closeDatabases();rmSync(temporary,{recursive:true,force:true});});
function enabled(){Object.assign(process.env,{PAYMENTS_ENABLED:"true",STRIPE_MODE:"test",STRIPE_SECRET_KEY:"sk_test_synthetic_only",STRIPE_WEBHOOK_SECRET:webhookSecret});}
function quote(){const created=createPaymentQuote(inquiryId,ownerId,details,randomUUID());return {...created,token:new URL(created.paymentUrl).pathname.split("/").at(-1)!};}
function request(path:string,body:unknown={},options:{cookie?:string;origin?:string;key?:string;method?:string}={}){
  const method=options.method||"POST";
  return new Request(`${origin}${path}`,{method,headers:{"content-type":"application/json",origin:options.origin||origin,"idempotency-key":options.key||randomUUID(),...(options.cookie?{cookie:options.cookie}:{})},body:method==="GET"?undefined:JSON.stringify(body)});
}
async function checkout(created:ReturnType<typeof quote>){
  let captured:Stripe.Checkout.SessionCreateParams|undefined;
  const session={id:`cs_test_${randomUUID().replaceAll("-","")}`,object:"checkout.session",url:"https://checkout.stripe.com/c/pay/synthetic",livemode:false,amount_total:details.amountCents,currency:"usd",mode:"payment",client_reference_id:created.quote.id,metadata:{quoteId:created.quote.id,inquiryId},expires_at:Math.floor(Date.now()/1000)+3600,status:"open",payment_status:"unpaid",payment_intent:null} as unknown as Stripe.Checkout.Session;
  const result=await createQuoteCheckout(created.token,{createSession:async(params,key)=>{captured=params;assert.equal(key,`hid-quote-${created.quote.id}`);return session;}});
  return {session,captured:captured!,result};
}
function event(session:Stripe.Checkout.Session,type="checkout.session.completed",overrides:Partial<Stripe.Checkout.Session>={}){
  const value={id:`evt_${randomUUID().replaceAll("-","")}`,object:"event",type,livemode:false,created:Math.floor(Date.now()/1000),data:{object:{...session,status:"complete",payment_status:"paid",payment_intent:"pi_synthetic",...overrides}}};
  const raw=Buffer.from(JSON.stringify(value));
  const signature=new Stripe("sk_test_synthetic_only").webhooks.generateTestHeaderString({payload:raw.toString(),secret:webhookSecret});
  return {raw,signature,value};
}
async function handle(signed:ReturnType<typeof event>,current=signed.value.data.object as Stripe.Checkout.Session){
  return processPaymentWebhook(signed.raw,signed.signature,{retrieveSession:async()=>current});
}

test("owner can prepare an immutable offline quote with a hashed capability and idempotent replay",()=>{
  const key=randomUUID();
  const created=createPaymentQuote(inquiryId,ownerId,details,key);
  assert.equal(paymentsConfiguration().available,false);
  assert.deepEqual(createPaymentQuote(inquiryId,ownerId,details,key).quote,created.quote);
  assert.throws(()=>createPaymentQuote(inquiryId,ownerId,{...details,amountCents:1},randomUUID()),(error)=>error instanceof ApiError&&error.status===422);
  assert.throws(()=>createPaymentQuote(inquiryId,ownerId,{...details,amountCents:20000},key),(error)=>error instanceof ApiError&&error.status===409);
  const token=new URL(created.paymentUrl).pathname.split("/").at(-1)!;
  const raw=getDatabase().prepare("SELECT * FROM payment_quotes").get();
  assert.ok(!JSON.stringify(raw).includes(token));
  assert.equal(publicPaymentQuote(token).amountCents,12500);
  assert.equal(listPaymentQuotes(inquiryId).length,1);
});

test("quote APIs require owner authorization and same origin",async()=>{
  const path=`/api/admin/inquiries/${inquiryId}/payment`,context={params:Promise.resolve({id:inquiryId})};
  assert.equal((await createRoute(request(path,details),context)).status,401);
  assert.equal((await listRoute(request(path,{}, {method:"GET"}),context)).status,401);
  assert.equal((await createRoute(request(path,details,{cookie,origin:"https://foreign.example"}),context)).status,403);
  const response=await createRoute(request(path,details,{cookie}),context);
  assert.equal(response.status,201);
  assert.match(response.headers.get("cache-control")||"",/no-store/);
  const result=await response.json();
  assert.equal((await revokeRoute(request(path,{quoteId:result.quote.id},{cookie,method:"DELETE"}),context)).status,200);
});

test("customer amounts are rejected and disabled or mismatched environments make no provider call",async()=>{
  const created=quote();
  let calls=0;
  const stub=async()=>{calls++;throw new Error("must not be called");};
  await assert.rejects(()=>createQuoteCheckout(created.token,{createSession:stub}),(error)=>error instanceof ApiError&&error.status===503);
  assert.equal((await checkoutRoute(request("/api/payments/checkout",{token:created.token,amountCents:1},{cookie}))).status,422);
  enabled();process.env.STRIPE_SECRET_KEY="sk_live_synthetic_only";
  await assert.rejects(()=>createQuoteCheckout(created.token,{createSession:stub}),(error)=>error instanceof ApiError&&error.status===503);
  Object.assign(process.env,{STRIPE_MODE:"live",PAYMENTS_LIVE_APPROVED:"false"});
  await assert.rejects(()=>createQuoteCheckout(created.token,{createSession:stub}),(error)=>error instanceof ApiError&&error.status===503);
  assert.equal(calls,0);
});

test("expired and revoked quotes cannot open checkout",async()=>{
  const created=quote();enabled();
  await assert.rejects(()=>createQuoteCheckout(created.token,{now:()=>created.quote.expiresAt+1}),(error)=>error instanceof ApiError&&error.status===410);
  revokePaymentQuote(inquiryId,created.quote.id,ownerId);
  await assert.rejects(()=>createQuoteCheckout(created.token),(error)=>error instanceof ApiError&&error.status===410);
  assert.equal(publicPaymentQuote(created.token).status,"revoked");
});

test("checkout uses only the stored amount and reuses one provider session",async()=>{
  const created=quote();enabled();
  const result=await checkout(created);
  const item=result.captured.line_items?.[0];
  assert.equal(item?.price_data?.unit_amount,12500);
  assert.equal(item?.price_data?.currency,"usd");
  assert.equal(item?.quantity,1);
  assert.equal(result.captured.ui_mode,"hosted_page");
  assert.match(result.captured.integration_identifier || "",/^hidepot_quotes_[a-z]{8}$/);
  assert.equal(result.captured.allowed_payment_method_types,undefined);
  assert.deepEqual(await createQuoteCheckout(created.token,{createSession:async()=>{throw new Error("duplicate provider call");}}),result.result);
  assert.throws(()=>revokePaymentQuote(inquiryId,created.quote.id,ownerId),(error)=>error instanceof ApiError&&error.status===409);
});

test("least-privilege restricted test keys work without admitting a live-mode key",async()=>{
  const created=quote();enabled();process.env.STRIPE_SECRET_KEY="rk_test_synthetic_only";
  assert.equal(paymentsConfiguration().available,true);
  await checkout(created);
  process.env.STRIPE_SECRET_KEY="rk_live_synthetic_only";
  assert.equal(paymentsConfiguration().available,false);
});

test("concurrent checkout creation is fenced and a transport retry reuses provider idempotency",async()=>{
  const created=quote();enabled();
  let finish!:(session:Stripe.Checkout.Session)=>void;
  const waiting=new Promise<Stripe.Checkout.Session>((resolve)=>{finish=resolve;});
  const first=createQuoteCheckout(created.token,{createSession:async()=>waiting});
  await assert.rejects(()=>createQuoteCheckout(created.token,{createSession:async()=>{throw new Error("second call forbidden");}}),(error)=>error instanceof ApiError&&error.status===409);
  finish({id:"cs_test_pending",url:"https://checkout.stripe.com/c/pay/synthetic",livemode:false,amount_total:12500,currency:"usd",client_reference_id:created.quote.id,metadata:{quoteId:created.quote.id,inquiryId},expires_at:Math.floor(Date.now()/1000)+3600} as unknown as Stripe.Checkout.Session);
  await first;
});

test("valid signed paid webhooks confirm exactly once and browser return cannot mark payment paid",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);
  assert.equal(publicPaymentQuote(created.token).status,"checkout");
  const signed=event(session);
  assert.equal((await handle(signed)).paid,true);
  assert.equal(publicPaymentQuote(created.token).status,"paid");
  assert.equal((await handle(signed)).duplicate,true);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='payment.confirmed'").get() as {n:number}).n,1);
  assert.equal((getDatabase().prepare("SELECT COUNT(*) AS n FROM payment_events").get() as {n:number}).n,1);
  const stored=getDatabase().prepare("SELECT * FROM payment_events").get();
  assert.ok(!JSON.stringify(stored).includes("payment_intent"));
});

test("signed retries with formatting, key order, and pending-webhook changes acknowledge the same event without mutation",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);const signed=event(session);
  await handle(signed);
  const originalEvent=getDatabase().prepare("SELECT * FROM payment_events WHERE event_id=?").get(signed.value.id);
  const originalQuote=getDatabase().prepare("SELECT * FROM payment_quotes WHERE id=?").get(created.quote.id);
  const variants=[
    JSON.stringify({...signed.value,pending_webhooks:3},null,2),
    JSON.stringify({pending_webhooks:0,data:{object:Object.fromEntries(Object.entries(signed.value.data.object).reverse())},created:signed.value.created,livemode:false,type:signed.value.type,object:signed.value.object,id:signed.value.id}),
  ];
  for(const body of variants){
    const signature=new Stripe("sk_test_synthetic_only").webhooks.generateTestHeaderString({payload:body,secret:webhookSecret});
    const result=await processPaymentWebhook(Buffer.from(body),signature,{retrieveSession:async()=>{throw new Error("A settled duplicate must not request provider verification again.");}});
    assert.deepEqual(result,{received:true,duplicate:true});
    assert.deepEqual(getDatabase().prepare("SELECT * FROM payment_events WHERE event_id=?").get(signed.value.id),originalEvent,"retain the first delivery's audit hash");
    assert.deepEqual(getDatabase().prepare("SELECT * FROM payment_quotes WHERE id=?").get(created.quote.id),originalQuote);
  }
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='payment.confirmed'").get()?.n,1);
});

test("persisted event IDs still reject changed type, resource, mode, and invalid signatures",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);const signed=event(session);
  await handle(signed);
  const snapshot=getDatabase().prepare("SELECT * FROM payment_events WHERE event_id=?").get(signed.value.id);
  const variants=[
    {value:{...signed.value,type:"checkout.session.expired"},status:409},
    {value:{...signed.value,data:{object:{...signed.value.data.object,id:"cs_test_different_resource"}}},status:409},
    {value:{...signed.value,livemode:true},status:400},
  ];
  for(const variant of variants){
    const body=JSON.stringify(variant.value);
    const signature=new Stripe("sk_test_synthetic_only").webhooks.generateTestHeaderString({payload:body,secret:webhookSecret});
    await assert.rejects(()=>processPaymentWebhook(Buffer.from(body),signature,{retrieveSession:async()=>{throw new Error("Conflicting duplicates must not reach the provider.");}}),(error)=>error instanceof ApiError&&error.status===variant.status);
  }
  await assert.rejects(()=>processPaymentWebhook(signed.raw,"invalid-signature"),(error)=>error instanceof ApiError&&error.status===400);
  assert.deepEqual(getDatabase().prepare("SELECT * FROM payment_events WHERE event_id=?").get(signed.value.id),snapshot);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='payment.confirmed'").get()?.n,1);
  assert.equal(publicPaymentQuote(created.token).status,"paid");
});

test("overlapping signed deliveries with different JSON settle one event transactionally",{timeout:5000},async()=>{
  const created=quote();enabled();const {session}=await checkout(created);const signed=event(session);
  const alternate=JSON.stringify({...signed.value,pending_webhooks:2},null,2);
  const alternateSignature=new Stripe("sk_test_synthetic_only").webhooks.generateTestHeaderString({payload:alternate,secret:webhookSecret});
  let arrivals=0,release!:()=>void;
  const gate=new Promise<void>((resolve)=>{release=resolve;});
  const retrieveSession=async()=>{
    if(++arrivals===2)release();
    await gate;
    return signed.value.data.object as Stripe.Checkout.Session;
  };
  const results=await Promise.all([
    processPaymentWebhook(signed.raw,signed.signature,{retrieveSession}),
    processPaymentWebhook(Buffer.from(alternate),alternateSignature,{retrieveSession}),
  ]);
  assert.equal(arrivals,2,"both deliveries passed the initial absence check before provider retrieval finished");
  assert.equal(results.filter((result)=>result.duplicate).length,1);
  assert.equal(results.filter((result)=>result.paid).length,1);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM payment_events").get()?.n,1);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='payment.confirmed'").get()?.n,1);
});

test("bad signatures, tampered payloads, and mismatched quote amounts never confirm payment",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);
  const valid=event(session);
  await assert.rejects(()=>processPaymentWebhook(valid.raw,"bad-signature"),(error)=>error instanceof ApiError&&error.status===400);
  assert.equal((await webhookRoute(new Request(`${origin}/api/payments/webhook`,{method:"POST",headers:{"stripe-signature":"bad-signature"},body:valid.raw}))).status,400);
  await assert.rejects(()=>processPaymentWebhook(Buffer.from(valid.raw.toString().replace("12500","1")),valid.signature),(error)=>error instanceof ApiError&&error.status===400);
  const wrongAmount=event(session,"checkout.session.completed",{amount_total:1});
  await assert.rejects(()=>handle(wrongAmount),(error)=>error instanceof ApiError&&error.status===422);
  const wrongSession=event({...session,id:"cs_test_wrong"});
  await assert.rejects(()=>handle(wrongSession),(error)=>error instanceof ApiError&&error.status===409);
  assert.equal(publicPaymentQuote(created.token).status,"checkout");
});

test("unpaid completion and out-of-order expiration never override a confirmed payment",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);
  const unpaid=event(session,"checkout.session.completed",{payment_status:"unpaid"});
  assert.equal((await handle(unpaid)).paid,false);
  assert.equal(publicPaymentQuote(created.token).status,"checkout");
  const paid=event(session,"checkout.session.async_payment_succeeded");
  await handle(paid);
  const expired=event(session,"checkout.session.expired",{status:"expired",payment_status:"unpaid"});
  await handle(expired);
  assert.equal(publicPaymentQuote(created.token).status,"paid");
  delete process.env.PAYMENTS_ENABLED;
  assert.equal((await handle(paid)).duplicate,true);
});

test("cross-mode events are rejected and session expiration requires a fresh owner quote",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);
  const crossMode=event({...session,livemode:true});
  await assert.rejects(()=>handle(crossMode),(error)=>error instanceof ApiError&&error.status===422);
  await assert.rejects(()=>createQuoteCheckout(created.token,{now:()=>session.expires_at*1000+1}),(error)=>error instanceof ApiError&&error.status===410);
  const expired=event(session,"checkout.session.expired",{status:"expired",payment_status:"unpaid"});
  await handle(expired);
  assert.equal(publicPaymentQuote(created.token).checkoutExpired,true);
});

test("a success-before-timeout retry uses exactly the same durable key and parameters",async()=>{
  const created=quote();enabled();let now=Date.now();
  let firstParams!:Stripe.Checkout.SessionCreateParams,firstKey="";
  await assert.rejects(()=>createQuoteCheckout(created.token,{now:()=>now,createSession:async(params,key)=>{firstParams=structuredClone(params);firstKey=key;throw new Error("Synthetic connection loss after provider creation");}}),(error)=>error instanceof ApiError&&error.status===502);
  assert.throws(()=>revokePaymentQuote(inquiryId,created.quote.id,ownerId),(error)=>error instanceof ApiError&&error.status===409);
  now+=7000;
  await createQuoteCheckout(created.token,{now:()=>now,createSession:async(params,key)=>{
    assert.deepEqual(params,firstParams);assert.equal(key,firstKey);
    return {id:"cs_test_recovered",url:"https://checkout.stripe.com/c/pay/synthetic",livemode:false,amount_total:12500,currency:"usd",client_reference_id:created.quote.id,metadata:{quoteId:created.quote.id,inquiryId},expires_at:params.expires_at!} as unknown as Stripe.Checkout.Session;
  }});
  assert.equal(publicPaymentQuote(created.token).status,"checkout");
});

test("a current provider session overrides stale event snapshots without regressing paid state",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);
  const stale=event(session,"checkout.session.completed",{payment_status:"unpaid"});
  const current={...session,status:"complete",payment_status:"paid",payment_intent:"pi_current"} as unknown as Stripe.Checkout.Session;
  assert.equal((await handle(stale,current)).paid,true);
  assert.equal(publicPaymentQuote(created.token).status,"paid");
});

test("an early verified webhook binds a reserved session before the create response persists",async()=>{
  const created=quote();enabled();let release!:(session:Stripe.Checkout.Session)=>void;
  const pending=new Promise<Stripe.Checkout.Session>((resolve)=>{release=resolve;});
  const creating=createQuoteCheckout(created.token,{createSession:async()=>pending});
  const session={id:"cs_test_early",object:"checkout.session",url:"https://checkout.stripe.com/c/pay/synthetic",mode:"payment",livemode:false,amount_total:12500,currency:"usd",client_reference_id:created.quote.id,metadata:{quoteId:created.quote.id,inquiryId},expires_at:Math.floor(Date.now()/1000)+3600,status:"complete",payment_status:"paid",payment_intent:"pi_early"} as unknown as Stripe.Checkout.Session;
  assert.equal((await handle(event(session),session)).paid,true);
  assert.equal(publicPaymentQuote(created.token).status,"paid");
  release(session);await creating;
  assert.equal(publicPaymentQuote(created.token).status,"paid");
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='payment.confirmed'").get()?.n,1);
});

test("a matching signed session without a reserved operation requests provider retry",async()=>{
  const created=quote();enabled();
  const session={id:"cs_test_unreserved",mode:"payment",livemode:false,amount_total:12500,currency:"usd",client_reference_id:created.quote.id,metadata:{quoteId:created.quote.id,inquiryId},expires_at:Math.floor(Date.now()/1000)+3600,status:"complete",payment_status:"paid"} as unknown as Stripe.Checkout.Session;
  await assert.rejects(()=>handle(event(session),session),(error)=>error instanceof ApiError&&error.status===409);
  assert.equal(publicPaymentQuote(created.token).status,"open");
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM payment_events").get()?.n,0);
});

test("provider verification failures leave the event unprocessed for a safe retry",async()=>{
  const created=quote();enabled();const {session}=await checkout(created);const signed=event(session);
  await assert.rejects(()=>processPaymentWebhook(signed.raw,signed.signature,{retrieveSession:async()=>{throw new Error("Synthetic provider timeout");}}),(error)=>error instanceof ApiError&&error.status===502);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) AS n FROM payment_events").get()?.n,0);
  assert.equal(publicPaymentQuote(created.token).status,"checkout");
  assert.equal((await handle(signed)).paid,true);
});

test("a migrated unknown checkout without saved parameters requires reconciliation",async()=>{
  const created=quote();enabled();
  getDatabase().prepare("UPDATE payment_quotes SET checkout_started_at=?,checkout_parameters_encrypted=NULL WHERE id=?").run(Date.now()-100000,created.quote.id);
  let calls=0;
  await assert.rejects(()=>createQuoteCheckout(created.token,{createSession:async()=>{calls++;throw new Error("must not contact provider");}}),(error)=>error instanceof ApiError&&error.status===409);
  assert.equal(calls,0);
  assert.throws(()=>revokePaymentQuote(inquiryId,created.quote.id,ownerId),(error)=>error instanceof ApiError&&error.status===409);
});
