# Live deployment

The website is published at https://thehomeimprovementdepot.com on Cloudflare Workers Free, using the owner's existing registered domain. No paid hosting, disk, mailbox, or upgrade was added. The account had no paid subscriptions when checked.

## Domain, SSL and email

- The apex and www hostnames are attached to the Worker. Public TLS certificate verification passes.
- Cloudflare Always Use HTTPS redirects HTTP to HTTPS. The Worker redirects www page routes to the apex, preserving path and query. Static assets may be served directly on either hostname.
- Minimum TLS is 1.2, with TLS 1.3 enabled. Certificates are managed by Cloudflare.
- hello@thehomeimprovementdepot.com forwards to the verified the owner's verified Gmail inbox destination. Cloudflare reports routing ready/synced, with the forwarding rule enabled and provider-managed MX/SPF/DKIM records installed. An actual inbox delivery was not observed during deployment.
- Forwarding receives email into Gmail; it does not create an outgoing domain mailbox. The new address appears in the footer, contact page, privacy contact and business search metadata.

## Persistent backend and payments

Dynamic requests run inside one SQLite Durable Object named primary, retaining encrypted inquiries, owner sessions, quote approvals, catalog visibility, rate limits, notification leases and payment event deduplication. Static files bypass the object. No existing local customer database was uploaded.

Owner login with a Secure/HttpOnly cookie passed on HTTPS. Its session persisted after deployment. A synthetic inquiry submitted twice with one idempotency key produced one record. Public health returns 200; unauthenticated owner APIs return 401.

Stripe uses the connected Green Key & Company sandbox. A USD 1 sandbox payment for synthetic reference HID-20261228-2702C386 completed through hosted Checkout and the actual HTTPS provider webhook persisted paid status. No real funds moved. The production endpoint has its own signing secret, distinct from the local Stripe CLI listener. Only the four Checkout Session lifecycle events needed by this integration are subscribed.

Live verification found that raw JSON hashes incorrectly rejected equivalent signed webhook retries. Deduplication now checks authenticated event ID, event type and associated Checkout resource. Raw hashes remain for audit. Retries cannot repeat the confirmation or substitute another resource. Tests cover changed serialization/delivery counters, invalid signatures, reused IDs and exactly one confirmation.

Real charges remain disabled: STRIPE_MODE=test and PAYMENTS_LIVE_APPROVED=false. These values are private runtime bindings so switching modes needs no client-side key or source change. Before accepting customer money, the store owner must connect and verify the correct live merchant account and supply live keys plus a live webhook secret. Do not use the sandbox merchant as the store's live identity.

Owner inquiries work in the dashboard. Staff alerts now use the native Cloudflare email binding on the Free plan, restricted by the application to the existing verified staff recipient in a private runtime secret. Messages contain the order, the customer's name and phone (since version 3.29.0, at Hans's request) and a link to the request in the dashboard, not the customer's email, delivery address or notes. Existing queued alerts and a new synthetic inquiry were accepted on their first attempts; Gmail inbox receipt and sender authentication passed. The queue reports healthy with no pending/stalled/dead-letter alerts. Bounded retries remain; native provider timeouts can cause duplicate alerts, so exactly-once inbox delivery is not promised.

## Recovery and private configuration

SQLite Durable Objects include automatic 30-day point-in-time recovery history. A complete remote snapshot and recovery bookmark were exported without modifying the object. An independently encrypted local backup passed authenticated decryption, SQLite integrity verification and decryption of every inquiry in a temporary restore file. This verified a local restore, not an in-place production rollback.

Run `npm run cloudflare:backup` after authenticating the official CLI to make another verified encrypted export. Backups and manifests go to `.local/backups/cloudflare/`. The separate backup key defaults to `.local/launch/backup-key.txt`; retain it and the deployed DATA_ENCRYPTION_KEY separately in the owner's vault. Losing either key prevents recovery. Temporary plaintext exports are removed by the script.

Runtime secrets are in the ignored private `.local/launch/cloudflare-secrets.json` file and Cloudflare secrets. Owner access instructions are in `.local/launch/owner-access.txt`. One-time bootstrap is disabled after the first successful owner login. Credentials, payment capabilities, databases and backups are excluded from Git.

## Operations and limits

- Build: `npm run cloudflare:build`.
- Deploy with private configuration: `node_modules/.bin/cf deploy --prebuilt --provision=false --secrets-file .local/launch/cloudflare-secrets.json`.
- The compressed Worker is approximately 469KiB and uses free SQLite storage, with no R2/KV/D1 or paid binding provisioned.
- Free quotas can stop dynamic requests when exhausted; this setup does not automatically upgrade to a paid plan. Monitor traffic before campaigns.
- Public metadata and the 140-entry sitemap use the live canonical domain. Owner, API, payment and inquiry pages remain excluded from indexing. Optional Google Analytics remains disabled without an approved measurement ID; Cloudflare traffic metrics are available in the account.

References: [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api), and [email routing](https://developers.cloudflare.com/email-service/routing/).

Current validation: 140/140 public pages and 110/110 backend tests passed; typecheck/lint passed. Stripe reports zero pending webhook deliveries. The saved owner credentials matched the password hash in the recovered cloud snapshot without making another network request. The deployed source and operating instructions are maintained in this repository.

Staff-alert update: 116 backend tests passed before the final legacy sender-format compatibility regression. See VALIDATION.md for the final count and live receipt evidence. Hosting remains on the Free plan; no paid subscription was added.

## Live since 2026-12-28: the shop with quote requests (version 13, updated to version 27 the same day, then version 3.7.0, then 3.19.1, then 3.20.0, then 3.21.0, then 3.22.0, then 3.23.0, then 3.24.0, then 3.25.0, then 3.28.0, then 3.28.1, then 3.29.0, then 3.31.1, then 3.31.2, then 3.32.1, now version 3.33.0)

Customers fill a cart and send it as a quote request. There is no online payment. `SHOP_MODE` in `cloudflare.config.ts` is set to `quotes`, which keeps sample prices, sample stock and customer accounts off. Unconfirmed vendor sizes were never added to the code or the live database.

**To publish a newer version:**

1. `npm run cloudflare:backup`
2. `npm run cloudflare:build`
3. Deploy with the command under "Operations and limits"
4. If the quote, cart or email code changed, send one test quote, check that the alert arrives, then archive it in `/admin`

**To go back to the earlier site:**

1. `node scripts/versions.mjs restore version-5`
2. `npm run cloudflare:build`, then deploy with the same command

Do not use Cloudflare's own rollback button to reach a version before 13, and do not deploy older code. Version 13 upgraded the database, and earlier builds refuse to open an upgraded one, so every page would fail. The `restore` command keeps the matching database code. This was rehearsed on a copy: requests sent before and after the launch were all still in the dashboard.

Customers see their confirmation and reference number on the page. They do not get an email, because the free Cloudflare email plan only reaches the store's own verified address.

**To switch on customer confirmation emails:** turn on the Cloudflare Workers paid plan, check that `CUSTOMER_EMAIL_ADDRESS` is the address customers should reply to, set `CUSTOMER_EMAILS` to `"true"` in `cloudflare.config.ts`, then publish and send one test request to an address outside the store.

**To open customer accounts (Sign in and Register):** they stay hidden until all of this is done. Customer emails come first, because an account only exists after its owner opens an emailed link.

1. Turn on customer emails as above.
2. In Cloudflare, create a free Turnstile widget for `thehomeimprovementdepot.com`, in "Managed" mode. It gives a site key, which is public, and a secret key, which is not. The secret goes into the Worker's secrets as `TURNSTILE_SECRET_KEY`, never into this repository.
3. In `cloudflare.config.ts` set `TURNSTILE_SITE_KEY` to the site key, add `TURNSTILE_SECRET_KEY: bindings.secret()`, and set `CUSTOMER_ACCOUNTS` to `"true"`.
4. Publish, then register once with an address outside the store and open the emailed link.

To close accounts again, set `CUSTOMER_ACCOUNTS` to `"false"` and publish. Nothing is deleted. How accounts are protected: `docs/BACKEND.md`.

## Publishing without a "page couldn't load" moment

A page that was opened just before a publish still asks for the script files of the version it came from. Each publish therefore carries the files of earlier versions along for 30 days:

Servers also get a publish a few seconds apart, so a new page can ask a server that still runs the old version for a new file. The publish therefore happens twice: first the live version again with the new files added, then the new version.

Use the same `PUBLISHED_FILES_DIR=<a folder outside the repository>` for every step.

1. `npm run cloudflare:build`
2. `node scripts/keep-published-files.mjs restore`
3. `node scripts/keep-published-files.mjs bridge`, then publish as usual and wait one minute. Customers still see the live version.
4. `node scripts/keep-published-files.mjs next`, then publish as usual. Customers now see the new version.
5. `node scripts/keep-published-files.mjs save`

If step 3 says the live version was not remembered, skip it and step 4's `next`, publish once, and run `save`. To go back to an earlier version, build it and follow the same steps.

A page that still misses a file loads itself again once and gets the new version.
