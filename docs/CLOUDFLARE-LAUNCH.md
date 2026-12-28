# Domain-only launch

Approved scope: thehomeimprovementdepot.com, free Cloudflare hosting/SSL, and hello@thehomeimprovementdepot.com forwarding to hansvhalili@gmail.com. No paid Workers plan, Render service, mailbox subscription or add-on is authorized. The domain was available at USD11.17/year; checkout must recheck price and availability. Registration has not occurred.

## Backend preserved

The existing Next workflow remains available. A separate vinext/Cloudflare build routes dynamic requests through one SQLite Durable Object, retaining encrypted inquiries, owner sessions, quote approval, rate limits, notification leases and payment event deduplication. Static assets bypass that object. Transactions use Cloudflare's synchronous transaction API; filesystem-backed Node SQLite is used only by the local/Render workflows.

`npm run cloudflare:build` builds the app; `npm run cloudflare:check` performs a deployment dry run without provisioning or changing traffic. `npm run cloudflare:deploy` deploys only after account authorization and verification of the Free plan. Runtime secrets are provided privately; production payment creation remains disabled until merchant configuration is approved. Local .dev.vars and production secrets are ignored by Git.

## Verified

- Cloudflare build and deployment dry run passed. Worker compressed bundle approximately469KiB, below the Free plan's3MiB limit.
- 106 backend checks passed before the final Stripe portability correction; all17 payment regressions and the new real-workerd WebCrypto regression passed afterward. Final full-suite results are recorded in VALIDATION.md.
- 26 desktop/phone checks passed against the actual local Cloudflare runtime; two device-specific duplicates were skipped. All128 product routes and six collections worked. Inquiry submission, owner management, catalog visibility, private quote preparation/revocation, accessibility and security headers passed.
- A real USD1 sandbox Checkout completed through the Cloudflare app. Testing caught Stripe's Worker SDK requiring asynchronous WebCrypto signature verification. The handler now uses constructEventAsync. A valid signed replay of the provider's real event returned200 and persisted paid status; another Checkout attempt returned409. This replay was locally signed, not a second provider delivery. No real funds moved.
- Workerd regression verifies valid signatures, tampered/invalid rejection, duplicate handling and exactly one confirmation audit entry. Actual SQLite DO tests verify schema4, rollback, CAS counts, encryption, persistence boundaries and async request context.

## Remaining account steps

1. Sign in/create the owner's Cloudflare account and register only the chosen domain. Stay on Workers Free.
2. Authorize the official Cloudflare CLI. Verify the account and plan, then deploy the prepared build and private bootstrap settings. No existing local customer database or Stripe secrets are uploaded automatically.
3. Verify the Worker hostname, persistent owner/inquiry data after restart, trusted CF-Connecting-IP behavior, and an actual provider webhook on HTTPS.
4. Attach the custom domain using Cloudflare's generated configuration. Verify certificate, HTTPS redirect, canonical host and cookies. Enable indexing only after domain/content verification.
5. Create the forwarding address and verify hansvhalili@gmail.com as its destination. Apply provider-generated MX/SPF records and test forwarding. Email forwarding is not a separate sending mailbox.
6. Configure the production Stripe webhook and its own signing secret; a local CLI signing secret is not the production endpoint secret. Keep test mode until the store's merchant account and live settings are approved.

## Free-tier limits and recovery

Free Workers/SQLite Durable Objects have usage limits and can stop serving dynamic requests when quotas are exhausted; there is no automatic paid upgrade in this setup. The documented DO allowances include100,000 requests/day, five million rows read/day and100,000 rows written/day. Monitor usage before campaigns or expected traffic spikes.

SQLite Durable Objects provide automatic30-day point-in-time recovery. It restores the same object and is not an independent off-site copy. Cloud recovery must be rehearsed after deployment; it cannot be proven by local Miniflare tests. Retain encryption keys separately. Existing Node backup/restore tools remain for the Node deployment and do not back up the Cloudflare object.

References: [Free DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [storage/recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/), [framework guidance](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/), and [email routing](https://developers.cloudflare.com/email-service/routing/).
