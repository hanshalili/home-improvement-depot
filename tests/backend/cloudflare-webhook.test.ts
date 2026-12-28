import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import Stripe from "stripe";

test("workerd verifies Stripe WebCrypto signatures and settles exactly once", { timeout: 30_000 }, async () => {
  const secret = "whsec_synthetic_cloudflare_regression";
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "ts", contents: `
      import { Buffer } from "node:buffer";
      import { createCloudflareDatabase } from "./lib/server/db-cloudflare";
      import { runWithDatabase } from "./lib/server/db";
      import { saveInquiry } from "./lib/server/inquiries";
      import { createPaymentQuote, createQuoteCheckout, processPaymentWebhook } from "./lib/server/payments";
      globalThis.Buffer = Buffer;
      export class PaymentObject {
        constructor(ctx, env) {
          Object.assign(process.env, { NODE_ENV:"production", APP_ORIGIN:"https://fixture.invalid", TRUST_PROXY:"true", TRUSTED_IP_HEADER:"cf-connecting-ip", DATA_ENCRYPTION_KEY:env.DATA_ENCRYPTION_KEY, PAYMENTS_ENABLED:"true", STRIPE_MODE:"test", STRIPE_SECRET_KEY:"rk_test_synthetic_only", STRIPE_WEBHOOK_SECRET:env.WEBHOOK_SECRET });
          this.db = createCloudflareDatabase(ctx.storage);
        }
        fetch(request) { return runWithDatabase(this.db, async () => {
          try {
            if(request.method === "GET") {
              this.db.prepare("INSERT INTO owners(id,email,password_hash,created_at) VALUES(?,?,?,?)").run("owner-test","owner@example.test","unused-fixture-hash",1);
              const inquiry = saveInquiry({name:"Cloudflare Signature Test",email:"signature@example.invalid",type:"quote",message:"Synthetic signed payment verification.",productIds:[],consent:true},"synthetic_inquiry_key_1234");
              const result = createPaymentQuote(inquiry.id,"owner-test",{amountCents:100,purpose:"deposit",description:"Synthetic signed payment"},"synthetic_quote_key_1234");
              this.quoteId=result.quote.id;
              this.session={id:"cs_test_signature_fixture",url:"https://checkout.stripe.com/synthetic",mode:"payment",livemode:false,amount_total:100,currency:"usd",client_reference_id:this.quoteId,metadata:{quoteId:this.quoteId,inquiryId:inquiry.id},expires_at:Math.floor(Date.now()/1000)+3600,status:"open",payment_status:"unpaid"};
              await createQuoteCheckout(new URL(result.paymentUrl).pathname.split("/").at(-1),{createSession:async()=>this.session});
              this.session={...this.session,status:"complete",payment_status:"paid",payment_intent:"pi_synthetic"};
              return Response.json(this.session);
            }
            const result=await processPaymentWebhook(Buffer.from(await request.arrayBuffer()),request.headers.get("stripe-signature"),{retrieveSession:async()=>this.session});
            return Response.json({...result,status:this.db.prepare("SELECT status FROM payment_quotes WHERE id=?").get(this.quoteId).status,confirmations:this.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='payment.confirmed'").get().n});
          }catch(error){return Response.json({error:error.message},{status:error.status||500});}
        }); }
      }
      export default {fetch(request,env){return env.PAYMENTS.get(env.PAYMENTS.idFromName("test")).fetch(request);}};
    ` },
    bundle: true, platform: "neutral", format: "esm", target: "es2022", write: false,
    conditions: ["workerd", "worker", "browser"], external: ["node:*", "cloudflare:*"],
  });
  const runtime = new Miniflare({
    ...convertV4MiniflareOptions({ modules: true, script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-12-17", compatibilityFlags: ["nodejs_compat"],
      durableObjects: { PAYMENTS: { className: "PaymentObject", useSQLite: true } },
      bindings: { DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"), WEBHOOK_SECRET: secret },
      outboundService: () => Promise.reject(new Error("Provider requests must be mocked.")), cf: false,
    }), telemetry: { enabled: false }, enableDevRegistry: false,
  });
  try {
    const setup = await runtime.dispatchFetch("https://fixture.invalid/");
    assert.equal(setup.status, 200, await setup.clone().text());
    const session = await setup.json() as Stripe.Checkout.Session;
    const raw = JSON.stringify({ id: "evt_cloudflare_signature_fixture", type: "checkout.session.completed", livemode: false, data: { object: session } });
    const signature = new Stripe("rk_test_synthetic_only").webhooks.generateTestHeaderString({ payload: raw, secret });
    const deliver = (body: string, header = signature) => runtime.dispatchFetch("https://fixture.invalid/", { method: "POST", headers: { "Stripe-Signature": header }, body });
    const valid = await deliver(raw);
    assert.equal(valid.status, 200, await valid.clone().text());
    assert.deepEqual(await valid.json(), { received: true, paid: true, status: "paid", confirmations: 1 });
    const duplicate = await deliver(raw);
    assert.equal(duplicate.status, 200);
    assert.deepEqual(await duplicate.json(), { received: true, duplicate: true, status: "paid", confirmations: 1 });
    const sign = (body: string) => new Stripe("rk_test_synthetic_only").webhooks.generateTestHeaderString({ payload: body, secret });
    const sameEvent = JSON.parse(raw);
    const semanticRetries = [
      JSON.stringify({ ...sameEvent, pending_webhooks: 3 }, null, 2),
      JSON.stringify({ pending_webhooks: 0, data: { object: Object.fromEntries(Object.entries(session).reverse()) }, livemode: false, type: sameEvent.type, id: sameEvent.id }),
    ];
    for (const body of semanticRetries) {
      const retried = await deliver(body, sign(body));
      assert.equal(retried.status, 200, await retried.clone().text());
      assert.deepEqual(await retried.json(), { received: true, duplicate: true, status: "paid", confirmations: 1 });
    }
    for (const changed of [
      { ...sameEvent, type: "checkout.session.expired" },
      { ...sameEvent, data: { object: { ...session, id: "cs_test_different_resource" } } },
    ]) {
      const body = JSON.stringify(changed);
      const conflict = await deliver(body, sign(body));
      assert.equal(conflict.status, 409, await conflict.clone().text());
    }
    const finalReplay = await deliver(raw);
    assert.equal(finalReplay.status, 200);
    assert.deepEqual(await finalReplay.json(), { received: true, duplicate: true, status: "paid", confirmations: 1 });
    assert.equal((await deliver(raw + " ")).status, 400);
    assert.equal((await deliver(raw, "invalid")).status, 400);
  } finally { await runtime.dispose(); }
});
