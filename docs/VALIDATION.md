# Validation evidence

## Current hosted verification — 2026-12-28

- Published at https://thehomeimprovementdepot.com on Cloudflare Free. Valid TLS, HTTP-to-HTTPS 301 and www-to-apex 308 redirects verified. All 140 public sitemap pages, including every product, returned 200 with the new domain contact email.
- All 110 backend tests, TypeScript and ESLint passed. Tests include actual local workerd SQLite/WebCrypto, changed webhook serialization, concurrent duplicate delivery and exactly-once settlement. Earlier Cloudflare browser verification passed 26 desktop/phone checks with two device-specific skips.
- Live owner login and Secure session cookies passed. The same owner session and stored inquiry survived deployments. Repeated inquiry submission with one idempotency key produced one record. Unauthenticated owner APIs returned 401; invalid webhook signatures returned 400.
- A real USD 1 Stripe sandbox Checkout completed through the public HTTPS endpoint. The backend and customer page confirmed payment. After fixing equivalent-event deduplication, signed repeats returned 200 and Stripe reported zero pending webhook deliveries. A final recovered snapshot contained one inquiry, one paid quote, one payment event and exactly one confirmation audit entry. No real funds moved.
- Cloudflare reports free email routing ready/synced and the hello-address forwarding rule enabled to the verified Gmail destination. An actual inbox delivery was not observed.
- A complete cloud recovery snapshot/bookmark was exported, encrypted with a separate key, and restored into a temporary local database. SQLite integrity and every inquiry decryption passed. The encrypted backup remains private; temporary plaintext snapshots were removed. This did not perform an in-place production rollback.
- Runtime secrets and bootstrap password were excluded from source/build output; one-time owner bootstrap is now disabled. No paid hosting/mailbox services were added. Live Stripe charges, outbound application notification email and Google Analytics remain unconfigured.

See [live deployment details](CLOUDFLARE-LAUNCH.md). The sections below preserve earlier local validation history; statements that deployment was pending describe those earlier checks.

## Earlier local verification

Verified locally on 2026-12-27 with Node 25.8.2, Next.js 16.5.3, React 19.3.1, and the pinned dependency lockfile. The final browser run used the optimized standalone production server at an isolated `http://127.0.0.1:3001` with 321 synthetic inquiries, including its production Content Security Policy and session cookies.

## Results

| Check | Result |
|---|---|
| Production build | Passed with no build warnings |
| TypeScript / generated route types | Passed |
| ESLint | Passed |
| Backend/API integration tests | 89 passed, using real temporary SQLite databases and stubbed external transports |
| Browser checks | 36 passed; two intentionally skipped device-inapplicable duplicates |
| Product coverage | All 128 imported product routes returned 200 with their source-backed names |
| Collection coverage | All six collection routes returned 200 |
| Media references | All 149 referenced media paths exist; 176 source asset files downloaded with zero failures |
| Accessibility | No axe WCAG 2 A/AA and 2.1 AA violations on home, catalog, request, contact, and owner sign-in pages at desktop and phone sizes |
| Customer → owner workflow | Passed on desktop and phone: select, submit, save reference, owner sign-in, view matching request/line item, change status, reload, hide product, verify public 404 and sitemap removal, restore, sign out |
| Private route protections | Unauthenticated reads/updates and foreign-origin submissions rejected |
| Backup recovery | Online SQLite snapshot integrity check returned `ok`; all four saved presentation inquiries recovered and contact payloads decrypted successfully |
| Notification worker | Dry run completed and explicitly did not deliver messages |
| Operation bundles | Setup, notification, and backup standalone scripts compiled successfully |
| Production dependencies | npm audit reported zero known production dependency vulnerabilities at installation |
| Build secret scan | No private env, database, key, credential, or trace files in standalone output; independent review also found no configured secret literals in 414 application build artifacts |

The desktop-only route inventory check is skipped on phone; the mobile menu check is skipped on desktop. These two skips avoid duplicate/device-inapplicable work.

## Real issues found and corrected

- Owner setup now preserves existing encryption keys and refuses incompatible replacement keys before changing configuration.
- Existing secret files receive explicit private file permissions; passwords containing symbols survive environment reloads.
- SQLite rows are normalized to ordinary objects before crossing React's server/client boundary.
- Reveal animations retain fully readable text, and the mobile benefits section no longer requires horizontal scrolling.
- Product visibility updates also affect the dynamic sitemap.
- Runtime filesystem paths no longer cause the build to trace private project files into deployment output.
- Production launch uses Next's supported standalone server and preserves the existing database path.
- Container image-cache ownership and bundled administrative operations are included in the deployment recipe.

## Reviewable artifacts

- [Desktop homepage](previews/home-desktop.png)
- [Phone homepage](previews/home-mobile.png)
- [Owner walkthrough](OWNER-PRESENTATION.md)
- [Optimized prompt](OPTIMIZED-PROMPT.md)
- [Source inventory](ASSET-INVENTORY.md)
- [Backend operation details](BACKEND.md)

## Limits before public launch

This validates a local owner presentation, not a deployed production environment. Docker execution, a real email provider, production TLS/trusted-proxy behavior, external uptime alerts, production load, and production backup restoration remain to be validated on the chosen host. Automated accessibility checks supplement the manual desktop/phone review; they do not certify complete accessibility conformance.

Four pictured basin designs have descriptive names and require the owner's model identification. Some hardware models share source gallery photos. Confirm these associations and the store's media permissions, current details, privacy/retention copy, and staff configuration before launch. There are no invented product prices, stock counts, hours, promotions, or testimonials.

All saved presentation inquiries use clearly labeled test names and `presentation@example.com`. No external emails were sent, and the existing live Wix website was not changed.

## Backend remediation and launch-feature verification

- All three reviewed defects have database/API regressions and desktop/phone workflow checks. Tests verify old inquiries past300, global totals, search/update races, separate visitor budgets, fifth-attempt dead letters, retry limits and migration safety.
- Seventeen payment tests verify immutable request parameters after uncertain outcomes, restricted-key mode guards, early signed webhooks, fresh provider retrieval, duplicate/out-of-order settlement, no redirect settlement and safe migration. Browser tests verify approval, exact cents, private customer review, disabled Checkout, no indexing/referrer and revocation. Provider network calls are stubbed.
- Eleven backup tests verify consistent encrypted snapshots, tamper/wrong-key failure, original inquiry decryption, no-overwrite restore and the SDK upload stream/timeout. No cloud upload occurred.
- Eight SEO/analytics tests verify indexing gates, canonical stripping, structured facts and consent/path allowlists. No real analytics property or live Google delivery was configured; consent behavior still needs provider-staging verification.
- Typecheck, lint and optimized production build passed. Bundled background-worker smoke test produced safe queue diagnostics and exited gracefully on SIGTERM; disabled cloud backup made zero uploads.
- Stripe plugin installation, MCP OAuth and official implementation planner acceptance succeeded. Secret presence checks found no STRIPE_SECRET_KEY in the local server environment/configuration; no secret was printed.
- Docker executable exists but the daemon is not running, so container build/runtime testing remains unverified.
- Paid deployment, domain registration, mailbox/DNS setup, managed certificate issuance, real email and cloud backup delivery, real sandbox Checkout/webhook flow, live payments and external uptime alerts were not performed. See [launch plan](LAUNCH-PLAN.md).

Final preview refresh: homepage, health endpoint, original hero image and optimized hero image all returned 200. Migration to schema4 preserved all four original inquiry IDs; the new consistent snapshot passed SQLite integrity and all four contact payloads decrypted. The standalone output contained1683 files, zero private configuration/database files and zero configured secret literals.

Real Stripe sandbox verification is now complete: USD 1.00 hosted Checkout, actual CLI-forwarded signed webhook HTTP200, persisted paid status and exactly one confirmation audit entry. Paid-quote reuse returns409 and an invalid signature returns400. See [Stripe test result](STRIPE-TEST-RESULT.md). This does not enable live payments.

## Free Cloudflare migration

107 backend checks passed, including actual workerd SQLite and Stripe WebCrypto regressions. Typecheck/lint passed.26 Cloudflare desktop/phone checks passed with2 intentional device skips. Production build and non-provisioning dry run passed; compressed Worker approximately 469KiB. A real USD 1 sandbox Checkout through the Cloudflare app completed. A locally signed replay of its provider event returned 200 and saved paid status after correcting asynchronous WebCrypto verification; paid-quote reuse returned409. Actual Cloudflare account deployment, HTTPS, ingress behavior, email forwarding and cloud PITR rehearsal remain pending. See CLOUDFLARE-LAUNCH.md.

## Native free staff alerts — 2026-12-28

Cloudflare native staff alerts were deployed on the existing Free plan. The original queued synthetic notice and a new synthetic general inquiry were accepted in one attempt each; repeating the inquiry idempotency key created no second inquiry. Gmail confirmed both inbox receipts. The new alert contained only reference/type/admin URL; customer name, email and project message were absent, and sender authentication passed. Owner operations reported configured=true, status=ok, queued=0, inFlight=0, stalled=0 and deadLetter=0.

No live Stripe account is connected yet. The store owner must complete activation and supply live credentials through the vault; payments remain in test mode.
