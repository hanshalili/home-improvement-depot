import Stripe from "stripe";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { getDatabase, transaction, type Database } from "./db";
import { ApiError } from "./errors";
import { decryptPrivateData, encryptPrivateData } from "./privacy";
import { runtimeConfiguration } from "./runtime-config";

type PaymentMode = "test" | "live";
type QuoteStatus = "open" | "checkout" | "paid" | "revoked";
interface QuoteRow {
  id:string;inquiry_id:string;owner_id:string;token_hash:string;token_encrypted:string;
  amount_cents:number;currency:"usd";purpose:"deposit"|"full";description:string;mode:PaymentMode;
  status:QuoteStatus;expires_at:number;created_at:number;paid_at:number|null;stripe_session_id:string|null;
  stripe_payment_id:string|null;session_expires_at:number|null;checkout_url_encrypted:string|null;
  checkout_claim:string|null;checkout_claim_at:number|null;
  checkout_parameters_encrypted:string|null;checkout_started_at:number|null;
}
export interface PaymentQuoteSummary {
  id:string;inquiryId:string;amountCents:number;currency:"usd";purpose:"deposit"|"full";description:string;
  mode:PaymentMode;status:QuoteStatus;expiresAt:number;createdAt:number;paidAt:number|null;paymentUrl:string;
  checkoutStartedAt:number|null;checkoutPending:boolean;
}
export interface PaymentsConfiguration {available:boolean;mode:"test"|"live"|"disabled"}
const digest = (value:string) => createHash("sha256").update(value).digest("hex");
const keyPattern = /^[A-Za-z0-9_-]{16,100}$/;
const quoteInput = z.object({amountCents:z.number().int().min(50).max(99999999),purpose:z.enum(["deposit","full"]),description:z.string().trim().min(5).max(500),expiresInDays:z.number().int().min(1).max(30).default(7)}).strict();

function mode(): PaymentMode {
  const value = process.env.STRIPE_MODE || "test";
  if(value!=="test"&&value!=="live")throw new ApiError(503,"The payment service configuration needs attention.");
  return value;
}
function providerConfiguration(requireEnabled=true) {
  const selectedMode = mode();
  const secretKey = process.env.STRIPE_SECRET_KEY || "";
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "";
  const origin = runtimeConfiguration().origin;
  const keyMatchesMode = new RegExp(`^[sr]k_${selectedMode}_`).test(secretKey);
  if ((requireEnabled&&process.env.PAYMENTS_ENABLED!=="true") || !keyMatchesMode || !webhookSecret.startsWith("whsec_") || (selectedMode==="live"&&(process.env.PAYMENTS_LIVE_APPROVED!=="true" || !origin.startsWith("https://")))) {
    throw new ApiError(503,"Online payment is not configured yet. Please contact the showroom to arrange payment.");
  }
  return {mode:selectedMode,secretKey,webhookSecret,origin};
}
export function paymentsConfiguration(): PaymentsConfiguration {
  try { const config=providerConfiguration();return {available:true,mode:config.mode}; }
  catch { return {available:false,mode:process.env.PAYMENTS_ENABLED==="true"?(process.env.STRIPE_MODE==="live"?"live":"test"):"disabled"}; }
}
function audit(ownerId:string|null,action:string,id:string,details:unknown,now:number) {
  getDatabase().prepare("INSERT INTO audit_events(id,owner_id,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?)").run(randomUUID(),ownerId,action,id,JSON.stringify(details),now);
}
function summary(row:QuoteRow):PaymentQuoteSummary {
  const {token}=decryptPrivateData<{token:string}>(row.token_encrypted);
  return {id:row.id,inquiryId:row.inquiry_id,amountCents:row.amount_cents,currency:row.currency,purpose:row.purpose,description:row.description,mode:row.mode,status:row.status,expiresAt:row.expires_at,createdAt:row.created_at,paidAt:row.paid_at,paymentUrl:`${runtimeConfiguration().origin}/pay/${token}`,checkoutStartedAt:row.checkout_started_at,checkoutPending:Boolean(row.checkout_started_at&&!row.stripe_session_id)};
}
export function listPaymentQuotes(inquiryId:string):PaymentQuoteSummary[] {
  return (getDatabase().prepare("SELECT * FROM payment_quotes WHERE inquiry_id=? ORDER BY created_at DESC,id DESC").all(inquiryId) as unknown as QuoteRow[]).map(summary);
}
export function createPaymentQuote(inquiryId:string,ownerId:string,input:unknown,key:string,now=Date.now()) {
  if(!keyPattern.test(key))throw new ApiError(400,"A valid Idempotency-Key is required.");
  const parsed=quoteInput.safeParse(input);
  if(!parsed.success)throw new ApiError(422,"Check the quote amount, purpose, description, and expiry.");
  const value=parsed.data;
  const hash=digest(JSON.stringify({inquiryId,...value}));
  return transaction((db)=>{
    const existing=db.prepare("SELECT owner_id,quote_id,body_hash FROM payment_quote_requests WHERE key=?").get(key) as {owner_id:string;quote_id:string;body_hash:string}|undefined;
    if(existing){
      if(existing.owner_id!==ownerId||existing.body_hash!==hash)throw new ApiError(409,"This submission key belongs to a different quote.");
      const row=db.prepare("SELECT * FROM payment_quotes WHERE id=?").get(existing.quote_id) as unknown as QuoteRow;
      return {quote:summary(row),paymentUrl:summary(row).paymentUrl,replayed:true};
    }
    if(!db.prepare("SELECT id FROM inquiries WHERE id=?").get(inquiryId))throw new ApiError(404,"That inquiry was not found.");
    const id=randomUUID(),token=randomBytes(32).toString("base64url");
    db.prepare(`INSERT INTO payment_quotes(id,inquiry_id,owner_id,token_hash,token_encrypted,amount_cents,purpose,description,mode,expires_at,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(id,inquiryId,ownerId,digest(token),encryptPrivateData({token}),value.amountCents,value.purpose,value.description,mode(),now+value.expiresInDays*86400000,now);
    db.prepare("INSERT INTO payment_quote_requests(key,owner_id,quote_id,body_hash,created_at) VALUES(?,?,?,?,?)").run(key,ownerId,id,hash,now);
    audit(ownerId,"payment.quote.created",id,{amountCents:value.amountCents,currency:"usd",purpose:value.purpose},now);
    const row=db.prepare("SELECT * FROM payment_quotes WHERE id=?").get(id) as unknown as QuoteRow;
    return {quote:summary(row),paymentUrl:summary(row).paymentUrl,replayed:false};
  });
}
function byToken(token:string):QuoteRow {
  if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw new ApiError(404,"This payment link is unavailable.");
  const row=getDatabase().prepare("SELECT * FROM payment_quotes WHERE token_hash=?").get(digest(token)) as unknown as QuoteRow|undefined;
  if(!row)throw new ApiError(404,"This payment link is unavailable.");
  return row;
}
export function publicPaymentQuote(token:string,now=Date.now()) {
  const row=byToken(token);
  return {id:row.id,amountCents:row.amount_cents,currency:row.currency,purpose:row.purpose,description:row.description,mode:row.mode,status:row.status,expiresAt:row.expires_at,paidAt:row.paid_at,expired:row.expires_at<=now,checkoutExpired:Boolean(row.session_expires_at&&row.session_expires_at<=now),configuration:paymentsConfiguration()};
}
export function revokePaymentQuote(inquiryId:string,quoteId:string,ownerId:string,now=Date.now()) {
  return transaction((db)=>{
    const row=db.prepare("SELECT * FROM payment_quotes WHERE id=? AND inquiry_id=?").get(quoteId,inquiryId) as unknown as QuoteRow|undefined;
    if(!row)throw new ApiError(404,"That payment quote was not found.");
    if(row.status==="revoked")return {message:"This payment link is already revoked."};
    if(row.status!=="open"||row.checkout_claim||row.checkout_started_at)throw new ApiError(409,"Checkout has started or its provider outcome is uncertain. Reconcile the session in Stripe before changing this payment request.");
    db.prepare("UPDATE payment_quotes SET status='revoked' WHERE id=?").run(row.id);
    audit(ownerId,"payment.quote.revoked",row.id,{},now);
    return {message:"The payment link is revoked."};
  });
}
export interface CheckoutOptions {now?:()=>number;createSession?:(params:Stripe.Checkout.SessionCreateParams,key:string)=>Promise<Stripe.Checkout.Session>}
export async function createQuoteCheckout(token:string,options:CheckoutOptions={}) {
  const config=providerConfiguration();
  const clock=options.now||Date.now;
  const claim=randomUUID();
  const row=transaction((db)=>{
    const quote=byToken(token),now=clock();
    if(quote.mode!==config.mode)throw new ApiError(409,"This quote belongs to a different payment environment. Contact the showroom.");
    if(quote.status==="paid")throw new ApiError(409,"This payment has already been confirmed.");
    if(quote.status==="revoked"||quote.expires_at<=now)throw new ApiError(410,"This payment link has expired or was revoked. Request a new quote.");
    if(quote.stripe_session_id){
      if(!quote.session_expires_at||quote.session_expires_at<=now)throw new ApiError(410,"The hosted checkout expired. Ask the showroom for a new payment request.");
      return quote;
    }
    if(quote.checkout_claim&&Number(quote.checkout_claim_at)>now-90000)throw new ApiError(409,"Checkout is being prepared. Please try again in a moment.");
    let parameters=quote.checkout_parameters_encrypted;
    if(parameters){
      const reserved=decryptPrivateData<Stripe.Checkout.SessionCreateParams>(parameters);
      if(!reserved.expires_at||reserved.expires_at*1000<=now)throw new ApiError(410,"The reserved Checkout Session expired. Ask the showroom to reconcile it before issuing a replacement.");
    }else{
      if(quote.checkout_started_at)throw new ApiError(409,"A previous checkout operation needs provider reconciliation before it can be retried.");
      if(quote.expires_at-now<31*60000)throw new ApiError(410,"This payment request is closing soon. Ask the showroom for a new quote.");
      parameters=encryptPrivateData({mode:"payment",ui_mode:"hosted_page",integration_identifier:`hidepot_quotes_${Array.from(randomBytes(8),byte=>String.fromCharCode(97+byte%26)).join("")}`,client_reference_id:quote.id,metadata:{quoteId:quote.id,inquiryId:quote.inquiry_id},line_items:[{price_data:{currency:"usd",unit_amount:quote.amount_cents,product_data:{name:quote.description}},quantity:1}],success_url:`${config.origin}/pay/${token}?status=return`,cancel_url:`${config.origin}/pay/${token}?status=cancel`,expires_at:Math.floor(Math.min(quote.expires_at,now+24*60*60000)/1000)} satisfies Stripe.Checkout.SessionCreateParams);
    }
    db.prepare("UPDATE payment_quotes SET checkout_claim=?,checkout_claim_at=?,checkout_parameters_encrypted=?,checkout_started_at=COALESCE(checkout_started_at,?) WHERE id=?").run(claim,now,parameters,now,quote.id);
    return {...quote,checkout_parameters_encrypted:parameters};
  });
  if(row.stripe_session_id&&row.checkout_url_encrypted)return decryptPrivateData<{url:string}>(row.checkout_url_encrypted);
  try{
    const create=options.createSession||((params,key)=>new Stripe(config.secretKey).checkout.sessions.create(params,{idempotencyKey:key}));
    const parameters=decryptPrivateData<Stripe.Checkout.SessionCreateParams>(row.checkout_parameters_encrypted!);
    const session=await create(parameters,`hid-quote-${row.id}`);
    const url=session.url?new URL(session.url):null;
    if(!url||url.protocol!=="https:"||url.hostname!=="checkout.stripe.com"||session.livemode!==(config.mode==="live")||session.amount_total!==row.amount_cents||session.currency!=="usd"||session.client_reference_id!==row.id||session.metadata?.quoteId!==row.id||session.metadata?.inquiryId!==row.inquiry_id)throw new ApiError(502,"The payment service returned an unexpected checkout. Please contact the showroom.");
    transaction((db)=>{
      const attached=db.prepare("SELECT stripe_session_id,status FROM payment_quotes WHERE id=?").get(row.id) as {stripe_session_id:string|null;status:QuoteStatus};
      // A verified webhook may associate or settle this reserved session before the create response returns.
      if(attached.stripe_session_id===session.id&&(attached.status==="checkout"||attached.status==="paid"))return;
      const updated=db.prepare(`UPDATE payment_quotes SET status='checkout',stripe_session_id=?,session_expires_at=?,checkout_url_encrypted=?,checkout_claim=NULL,checkout_claim_at=NULL
        WHERE id=? AND status='open' AND checkout_claim=?`).run(session.id,session.expires_at*1000,encryptPrivateData({url:url.href}),row.id,claim);
      if(updated.changes!==1)throw new ApiError(409,"The payment request changed while checkout was prepared. Reload the page.");
      audit(null,"payment.checkout.created",row.id,{sessionId:session.id},clock());
    });
    return {url:url.href};
  }catch(error){
    getDatabase().prepare("UPDATE payment_quotes SET checkout_claim=NULL,checkout_claim_at=NULL WHERE id=? AND checkout_claim=?").run(row.id,claim);
    if(error instanceof ApiError)throw error;
    throw new ApiError(502,"Checkout could not be prepared. Please try again or contact the showroom.");
  }
}

export interface WebhookOptions {now?:number;retrieveSession?:(id:string)=>Promise<Stripe.Checkout.Session>}
export interface WebhookResult {received:boolean;duplicate?:boolean;ignored?:boolean;paid?:boolean}
export async function processPaymentWebhook(raw:Buffer,signature:string,options:WebhookOptions={}):Promise<WebhookResult> {
  const config=providerConfiguration(false);
  const now=options.now??Date.now();
  let event:Stripe.Event;
  // Workers' Stripe build uses WebCrypto, whose signature verification is async.
  try{event=await new Stripe(config.secretKey).webhooks.constructEventAsync(raw,signature,config.webhookSecret);}
  catch{throw new ApiError(400,"Invalid payment webhook signature.");}
  if(typeof event.id!=="string"||!/^evt_[A-Za-z0-9_-]{1,250}$/.test(event.id)||typeof event.type!=="string"||!event.data?.object)throw new ApiError(400,"Invalid payment event structure.");
  if(event.livemode!==(config.mode==="live"))throw new ApiError(400,"The payment event environment does not match.");
  const hash=digest(raw.toString("utf8"));
  const supported=["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"];
  const alreadyProcessed=(db:Database):boolean=>{
    const prior=db.prepare(`SELECT e.event_type,e.quote_id,q.stripe_session_id AS resource_id
      FROM payment_events e LEFT JOIN payment_quotes q ON q.id=e.quote_id WHERE e.event_id=?`)
      .get(event.id) as {event_type:string;quote_id:string|null;resource_id:string|null}|undefined;
    if(!prior)return false;
    // Signature and environment were verified above. Stripe retries can change
    // JSON formatting and delivery counters; event identity stays unchanged.
    const sameResource=!supported.includes(event.type)||(prior.quote_id!==null&&prior.resource_id===(event.data.object as {id?:string}).id);
    if(prior.event_type!==event.type||!sameResource)throw new ApiError(409,"This event identifier was already used for a different payment event.");
    return true;
  };
  if(alreadyProcessed(getDatabase()))return {received:true,duplicate:true};
  let currentSession:Stripe.Checkout.Session|null=null;
  if(supported.includes(event.type)){
    const sessionId=(event.data.object as Stripe.Checkout.Session).id;
    if(typeof sessionId!=="string"||!/^cs_(?:test|live)_[A-Za-z0-9_-]+$/.test(sessionId))throw new ApiError(422,"Invalid payment session identifier.");
    try{currentSession=await (options.retrieveSession||((id)=>new Stripe(config.secretKey).checkout.sessions.retrieve(id)))(sessionId);}
    catch{throw new ApiError(502,"The payment provider session could not be verified. Retry this event later.");}
    if(currentSession.id!==sessionId)throw new ApiError(422,"The provider returned a different payment session.");
  }
  return transaction((db)=>{
    if(alreadyProcessed(db))return {received:true,duplicate:true};
    if(!supported.includes(event.type)){
      db.prepare("INSERT INTO payment_events(event_id,payload_hash,event_type,applied,created_at) VALUES(?,?,?,0,?)").run(event.id,hash,event.type,now);
      return {received:true,ignored:true};
    }
    const session=currentSession!;
    const quoteId=session.metadata?.quoteId;
    const row=quoteId?db.prepare("SELECT * FROM payment_quotes WHERE id=?").get(quoteId) as unknown as QuoteRow|undefined:undefined;
    if(!row||session.mode!=="payment"||session.livemode!==(row.mode==="live")||session.currency!=="usd"||session.amount_total!==row.amount_cents||session.client_reference_id!==row.id||session.metadata?.inquiryId!==row.inquiry_id)throw new ApiError(422,"Payment event does not match the approved quote.");
    if(row.stripe_session_id&&session.id!==row.stripe_session_id)throw new ApiError(409,"The payment session is not associated with this quote.");
    if(!row.stripe_session_id){
      if(!row.checkout_parameters_encrypted||!row.checkout_started_at||row.status!=="open")throw new ApiError(409,"No reserved checkout operation exists for this payment session.");
      const checkoutUrl=session.url&&new URL(session.url).protocol==="https:"&&new URL(session.url).hostname==="checkout.stripe.com"?encryptPrivateData({url:session.url}):null;
      db.prepare("UPDATE payment_quotes SET status='checkout',stripe_session_id=?,session_expires_at=?,checkout_url_encrypted=?,checkout_claim=NULL,checkout_claim_at=NULL WHERE id=?").run(session.id,session.expires_at*1000,checkoutUrl,row.id);
      audit(null,"payment.checkout.associated",row.id,{sessionId:session.id},now);
    }
    const paid=session.status==="complete"&&session.payment_status==="paid";
    if(paid&&row.status!=="paid"){
      const paymentId=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id||null;
      db.prepare("UPDATE payment_quotes SET status='paid',paid_at=?,stripe_payment_id=? WHERE id=?").run(now,paymentId,row.id);
      audit(null,"payment.confirmed",row.id,{sessionId:session.id,paymentId,amountCents:row.amount_cents,currency:"usd"},now);
    }else if(session.status==="expired"&&row.status!=="paid"){
      db.prepare("UPDATE payment_quotes SET session_expires_at=MIN(COALESCE(session_expires_at,?),?) WHERE id=?").run(now,now,row.id);
      audit(null,"payment.checkout.expired",row.id,{sessionId:session.id},now);
    }
    db.prepare("INSERT INTO payment_events(event_id,payload_hash,event_type,quote_id,applied,created_at) VALUES(?,?,?,?,?,?)").run(event.id,hash,event.type,row.id,paid?1:0,now);
    return {received:true,paid:paid||row.status==="paid"};
  });
}
