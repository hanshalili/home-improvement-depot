# Stripe integration plan

The official Stripe plugin was installed with `codex plugin add stripe@openai-curated`. The official MCP server at `https://mcp.stripe.com` was added and OAuth authentication completed. Its `stripe_implementation_planner` generated and accepted guide `iguide_61W0o1LhH08UzJ7t0410jmHRTVyOA`, integration `hosted_web_0001`: one-time payments through hosted web Checkout.

The connected development account is the **Green Key & Company sandbox**, not a verified Home Improvement Depot live merchant account. Its account ID matches the supplied publishable test key. No merchant branding, bank details, or live settings were changed. The server secret is absent from this process environment and from local application configuration; a personal-vault network secret does not automatically make it available to the local app. Its value was never printed. Hosted Checkout does not require the supplied publishable key in browser code.

## Business flow

Customers browse the catalog and request a quote or design appointment. A signed-in owner agrees on a USD deposit or full amount, including applicable taxes and delivery costs, then prepares an immutable payment request. The private application link displays the approved description and amount and launches Stripe-hosted Checkout. This application-specific capability link supports one approved request and is not a reusable catalog Payment Link.

Use no subscriptions, Connect, stored card details, automatic tax calculations, or invented catalog prices. Refunds and disputes initially remain in the Stripe Dashboard. Staff must reconcile an existing session before issuing a replacement request or collecting a remaining balance.

## Planner requirements applied

- Authenticate owners and require same-origin mutations. Customers receive access to one record through an unguessable capability. Private pages have no indexing, referrer disclosure, or analytics.
- Persist the operation and immutable provider parameters before the network request. Retry the same idempotency key and exactly the same parameters, including timestamps, after uncertain responses. Retain unknown state and prevent local revocation while a provider session may exist.
- Enter card details only on Stripe's hosted page. The approved integer-cent amount, currency, line item, and redirect destinations come from the server.
- Verify webhook signatures using the SDK and raw bytes. Retrieve the current Checkout Session, validate its mode, amount, currency, and application association, then apply settlement and event deduplication in one transaction. Handle an event arriving before the create response is saved.
- Mark paid only after confirmed provider settlement. Redirects, failed attempts, stale events, and duplicate events cannot establish or undo payment.
- Keep secrets server-side and require separate test/live configuration. Live creation requires explicit merchant approval and HTTPS.
- Test production handlers with real SQLite and a mocked Stripe transport, including retries, unknown outcomes, early webhooks, duplicate/out-of-order events, authorization, and disabled operation. Exercise the owner and customer interfaces in a browser.

## External verification still required

Provide `STRIPE_SECRET_KEY` and the matching `STRIPE_WEBHOOK_SECRET` through the application's server environment. Do not paste secrets into chat or commit them. Configure the HTTPS webhook endpoint and complete a real sandbox Checkout, its webhook delivery, asynchronous/failure cases, and Dashboard reconciliation. The local automated suite stubs provider requests and does not prove external delivery.

Before live activation the store owner must verify the merchant account, legal/business details, settlement bank, statement descriptor, receipt settings, deposit/cancellation/refund policy, and applicable taxes. Dynamic payment methods and Link can be reviewed in that account; conversion and Adaptive Pricing settings must preserve the approved USD agreement. No purchases or live charges were authorized by approving this technical plan.

References: [Stripe MCP setup](https://docs.stripe.com/mcp), [hosted Checkout](https://docs.stripe.com/payments/accept-a-payment?payment-ui=checkout&ui=stripe-hosted), [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment), [idempotent requests](https://docs.stripe.com/api/idempotent_requests), and [webhooks](https://docs.stripe.com/webhooks).

Final skill alignment: restricted mode-matching keys are accepted and recommended; hosted-page mode, Dashboard-managed dynamic payment methods, and a persisted integration identifier are explicit. Seventeen payment regressions pass.
