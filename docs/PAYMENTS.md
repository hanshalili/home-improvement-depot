# Approved quote and deposit payments

The application can prepare an owner-approved USD payment request for a saved inquiry. Payments are disabled by default. No real Stripe API call, payment, merchant onboarding, card submission, or external webhook delivery was performed during implementation.

## Customer and owner flow

1. A signed-in owner confirms the project with the customer and creates a fixed amount, purpose (`deposit` or `full`), description, and expiry. Amounts are integer cents between 50 and 99,999,999; links expire after 1–30 days.
2. The owner receives a private capability link. The lookup token is hashed in storage; an encrypted copy supports authorized owner copy/replay. The owner must send the link through their approved communication channel. The application does not send it automatically.
3. The customer reviews the amount and project description. When payment configuration is available, a server request creates a hosted Stripe Checkout Session using the stored amount. The customer cannot supply an alternate amount, quantity, currency, discount, or redirect destination.
4. Card details are entered on Stripe's hosted page. A browser redirect or `status=return` query does not confirm payment.
5. A verified, matching, actually paid provider event marks the request paid. The owner workspace can show the persisted status. “Paid” confirms the approved payment amount, not fulfillment, completion, a refund policy, or delivery of goods.

## Configuration

| Variable | Meaning |
|---|---|
| `PAYMENTS_ENABLED=true` | Explicitly enables outbound Checkout creation |
| `STRIPE_MODE=test` | Default environment; use `live` only for an approved merchant launch |
| `STRIPE_SECRET_KEY` | A matching `rk_test_...` or `rk_live_...` restricted server secret is preferred; existing `sk_...` secrets are supported; never expose to client code |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` signing secret for this endpoint/environment |
| `PAYMENTS_LIVE_APPROVED=true` | Additional explicit guard required for live mode |
| `APP_ORIGIN` | Exact website origin; live mode requires HTTPS and the normal production proxy configuration |

Owners may prepare test-mode requests while payments are disabled. The customer page then clearly says online payment is unconfigured. Requests persist their environment; changing a test configuration to live does not turn old test requests into live payments. Issue a new owner-approved request after a mode change.

Configure the merchant's webhook endpoint as `/api/payments/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Retain the mode, key, and signing secret needed to settle existing sessions even when disabling creation of new Checkout Sessions.

## Internal API contracts

| Method / route | Access | Request / result |
|---|---|---|
| GET `/api/admin/inquiries/[id]/payment` | Owner | Lists the inquiry's approved quotes and configuration flags |
| POST same route | Owner + same origin | `{amountCents,purpose,description,expiresInDays?}` with `Idempotency-Key`; creates an immutable request and returns its private link |
| DELETE same route | Owner + same origin | `{quoteId}`; revokes a link before checkout begins |
| POST `/api/payments/checkout` | Same origin + signed visitor rate limit | Strict `{token}` body; returns a verified Stripe-hosted URL |
| POST `/api/payments/webhook` | Stripe signature | Bounded raw request bytes; SDK signature/timestamp verification before processing |

Quote creation, revocation, Checkout association, and payment confirmation produce audit events. Event IDs and payload hashes deduplicate webhooks transactionally. The application persists provider session/payment IDs and approved amounts, without saving raw Stripe payloads or customer billing/card data.

## Recovery and constraints

- A quote reserves the complete encrypted Checkout parameters (including its expiry and redirects) before contacting Stripe. Retries after a timeout or crash reuse exactly those parameters and the same idempotency key. An uncertain provider outcome keeps the reservation and blocks local revocation until reconciliation.
- Active Checkout Sessions are not revoked locally. Expire/reconcile them through Stripe before changing the payment request. Paid requests are not reverted by expired/failed events received later.
- After the hosted session expires, the customer needs a fresh owner-approved request; automatic new sessions are deliberately avoided. Do not issue a replacement until staff reconcile the previous session in Stripe.
- After signature verification, the handler retrieves the current Checkout Session from Stripe before applying state. Invalid signatures, mode/currency/amount mismatches, unknown operations, and unexpected session IDs cannot confirm payment. A verified early webhook may associate the current provider session with a matching durable reservation; unknown/not-ready operations return an error for retry. Event deduplication and state changes commit together.
- Payment links are sensitive bearer capabilities. Do not put them into analytics, public pages, support screenshots, or unrestricted logs. Configure reverse-proxy request logging to redact `/pay/[token]` and Stripe webhook bodies.
- This scope does not implement refunds, disputes, financing, subscription billing, automatic tax calculation, shipping, or live inventory. The owner-approved amount and project terms must be correct before the link is shared.

## Verification and launch work

Sixteen focused tests use the official Stripe SDK for signature generation/verification and stub all provider session creation/retrieval. They cover owner authorization, immutable quotes and exact durable idempotency parameters, hashed tokens, amount tampering, expiry/revocation, one-session reuse/concurrency, disabled/test/live guards, signature failure, replay, amount/session mismatches, fresh provider state, early webhook association, unpaid events, and out-of-order delivery. Schema migration tests preserve v1/v2 notification data while applying v3 payment tables and v4 durable operation parameters.

Before a real launch, the merchant must complete Stripe onboarding, supply account-scoped secrets, validate test Checkout and real webhook delivery on the chosen HTTPS host, review project/tax/cancellation/refund terms, reconcile payments operationally, and explicitly approve live mode. These steps remain external setup and verification work.

Implementation references: [Stripe hosted Checkout](https://docs.stripe.com/checkout/quickstart), [Checkout Session creation](https://docs.stripe.com/api/checkout/sessions/create), and [webhook signature verification](https://docs.stripe.com/webhooks/signature).

Prefer a restricted API key permitting only the required Checkout Session creation/read and related inline product/price/payment operations. Verify its exact permissions in the sandbox; do not default to a full-access key. Dynamic payment methods are controlled in the Stripe Dashboard. Checkout uses explicit hosted-page mode and a durably saved integration identifier.
