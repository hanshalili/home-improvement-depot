# Backend and owner workspace

The backend is implemented locally and uses SQLite on a persistent disk. Customer inquiries, selected product snapshots, owner sessions, publication controls, an audit trail, and a notification outbox are real stored records. This preview does not change the live Wix site, process payments, assert stock, or automatically confirm appointments.

## Start and owner access

Use Node 24 or later, install the lockfile dependencies, and run:

```sh
npm run setup:admin
npm run dev
```

Setup creates an owner and stores private local access details in `.local/admin-credentials.txt`. The generated `.env.local`, credential file, local key, and database are ignored by Git. Generated configuration and credentials are restricted to mode0600, and the credential directory to0700. The default local owner email is `owner@preview.local`; it is a preview identity, not an external account. Sign in at `/admin`.

To use your own identity, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before running setup. Passwords must have14–256 characters. Setup persists an exact password copy in `ADMIN_PASSWORD_BASE64` to avoid env-file quoting corruption; encoding does not make it safe to share. Explicitly supplied `ADMIN_PASSWORD` takes precedence. Re-running setup rotates that owner's password and invalidates previous sessions. There is no public registration, password-reset email, or default shared password.

Setup preserves an existing nonproduction `.local/data-key` when adopting runtime-managed encryption. If the configured key cannot decrypt an existing inquiry, setup stops before changing credentials/configuration. Losing every copy of the key loses access to encrypted customer information; never replace an established key without an explicit data migration.

Production bootstrap accepts `SETUP_ENV_PATH` and `SETUP_CREDENTIALS_PATH` so a nonroot container can write to its mounted `/app/storage` directory. Without a production `SETUP_ENV_PATH`, secrets remain runtime-injected. The orchestrator's Docker operations bundles support bootstrap without the development toolchain. Supply `DATA_ENCRYPTION_KEY` and the exact HTTPS `APP_ORIGIN` before production setup.

## Data model and migrations

`lib/server/db.ts` applies a versioned, transactional schema migration, enables foreign keys and WAL, and sets a five-second busy timeout. SQL uses bound parameters. Tables:

| Table | Purpose |
|---|---|
| owners, sessions | Password hashes and expiring hashed opaque sessions |
| inquiries | Reference/type/status, timestamps, encrypted private customer payload |
| inquiry_items | Source product ID/name snapshots for the request |
| product_visibility | Owner publication overrides without changing the imported source catalog |
| idempotency_keys | Atomic request deduplication and payload-conflict detection |
| rate_limits | Durable request/authentication throttling |
| notification_outbox | Transactionally queued delivery, retry state, and generic error text |
| audit_events | Owner status/visibility changes without copying customer contact data |

Contact name, email, phone, project message, preferred date, and consent timestamp are encrypted using Node's established AES-256-GCM implementation. The runtime key is a64-character hex `DATA_ENCRYPTION_KEY`; nonproduction may create a restricted local key. Production refuses to store/decrypt customer information without an explicit key. Owner passwords use scrypt with fresh random salts; session cookies contain random tokens whose SHA-256 hashes are stored in the database. Sessions expire after12hours, logout invalidates them, and password rotation removes them.

## HTTP contract

These are application-internal same-origin endpoints, versioned with the deployed application. A future external API should introduce `/api/v1` rather than silently change these contracts.

| Method and route | Access | Contract |
|---|---|---|
| POST `/api/inquiries` | Public same-origin | `InquiryInput` from `lib/types.ts`; requires `Idempotency-Key` (16–100 letters/digits/underscore/hyphen; UUID works). Returns201 `{id,reference,message}` or200 on an identical replay. |
| POST `/api/admin/login` | Public same-origin, throttled | `{email,password}`; returns owner identity and sets an HttpOnly SameSite=Strict session cookie, Secure in production. |
| POST `/api/admin/logout` | Same-origin | Invalidates session and expires cookie. |
| GET `/api/admin/inquiries` | Owner | Private no-store paginated response across all inquiries, with global summary counts. Use protected POST search so contact terms never enter URLs. |
| PATCH `/api/admin/inquiries/[id]` | Owner same-origin | `{status}` where status is new/contacted/in-progress/completed/archived; records audit event. |
| PATCH `/api/admin/products/[id]` | Owner same-origin | `{published:boolean}`; verifies source product existence and records audit event. |

Errors preserve the agreed frontend shape `{error:string,fieldErrors?:Record<string,string[]>}`:400 malformed/invalid submission key,401 sign-in required,403 origin rejected,404 missing record,409 idempotency payload conflict,413 oversized body,415 unsupported media type,422 validation,429 throttled,500 generic backend failure. Exception details, SQL, credentials, and customer payloads are not returned or logged.

Inputs allow name2–120 characters, message10–5000, email up to254, optional valid phone up to40, up to30 product IDs, explicit consent, and an optional valid preferred date within the next year. Selection IDs must exist and be published at submission time. Appointments stay requests until the staff contacts the customer. A honeypot prevents automated entries from reaching storage; it is one layer, not a substitute for managed abuse protection under heavy traffic.

The storefront filters hidden products server-side before passing catalog props to the client. Previously stored inquiry line items remain useful when a product is later hidden. Product publication is not a live inventory assertion.

## Origin, proxy, and rate limits

Mutation routes require an exact `Origin` match and reject cross-site Fetch Metadata. Bodies are limited by their actual streamed byte size, not just Content-Length. Inquiry submissions allow12 attempts per15minutes and owner login8 attempts per15minutes. Buckets survive app restarts. Forwarded IP headers are ignored unless `TRUST_PROXY=true`; production must have a trusted reverse proxy that strips/replaces client-supplied forwarding headers. Without it, the application conservatively shares a bucket across clients. Add edge-level abuse protection/MFA/retention controls appropriate to the store before a public launch.

## Email outbox

Submissions and their outbox entries commit in one transaction. With no provider, the owner dashboard explicitly says alerts are queued and not delivered. Optional Resend staff notifications require all of `RESEND_API_KEY`, a verified `NOTIFICATION_FROM`, and the actual staff `NOTIFICATION_EMAIL`. Configure provider/account/domain with the owner, then schedule:

```sh
npm run notifications:process -- --deliver
```

The worker processes at most20 queued records per run, atomically claims work, uses provider idempotency keys, applies exponential retry delays, and stops after five attempts. Without `--deliver`, no delivery starts. Provider response bodies are not saved. A provider failure never discards the customer inquiry. Delivery is implemented but was not live-tested with a paid/external provider.

## Error tracking

`lib/server/problems.ts` keeps a list of failures in the `site_problems` table, shown in the dashboard under Sign-in & people. It was chosen over an outside service such as Sentry because it needs no account, no extra script on the page and no data leaving the store's own database.

| Kind | Where it is noticed |
|---|---|
| `server` | `watchRequest()` in `cloudflare/worker.ts`: an API answer of 500 or above, or a request that crashed. Only on Cloudflare, not in the local Node preview |
| `page` | `onRequestError()` in `instrumentation.ts`: a page that failed while it was made |
| `crash` | `components/problem-reports.tsx`: an error in one of this website's own scripts in a visitor's browser |
| `form` | `sendForm()` in `lib/problem-report.ts`: a send that got no answer or a refusal the customer cannot fix |

- **Stored:** address with every unknown part replaced by "…", kind of error, status, script file with line and column, count, first and last time. **Never stored:** error messages, form contents, full addresses, visitor or network details. A browser report with any other field is refused.
- **Limits:** 20 browser reports per network in 15 minutes and 200 in total, 200 lines in the list, 30 days.
- **Email:** the Store alarm sends one email about each new problem to `NOTIFICATION_EMAIL`, at most one an hour. Clearing the list makes a returning problem new again.
- **Not covered:** a complete outage, which the uptime monitor reports, and a browser that cannot reach the website at all.

## Automatic checks

`.github/workflows/tests.yml` runs the backend tests, type check, code style and the Cloudflare build on every push. It has read-only access and no keys, and it never publishes. The browser tests (`npm run test:e2e`) are still run by hand.

## Backup, restore, deployment limits

Use `npm run db:backup` for the orchestrator's online consistent SQLite backup. Back up `DATA_ENCRYPTION_KEY` (or the original local key) separately in a secure secret store and protect backup access. A database copy without its key cannot recover customer content. Restoring requires stopping writes, restoring the consistent backup and matching key, then verifying a known inquiry and owner sign-in before reopening.

This app needs a persistent volume and access to one consistent database. Do not deploy the unmodified SQLite configuration to ephemeral serverless storage or independent multi-instance disks. Move to PostgreSQL for multiple writing application instances. Configure TLS, trusted proxy headers, automated encrypted backups, uptime alerts, staff identities, final privacy/retention policy, and scheduled notification delivery before launch. Server pagination and authenticated encrypted-contact search cover the complete database. Signed visitor limits isolate customers, and exhausted notification leases have an audited owner retry path.

## Verification

`npm test` exercises real API handlers and temporary SQLite databases: encrypted durable inquiry storage; idempotent/concurrent retries; validation; unknown/hidden products; owner login/logout/session expiry/rotation; private read and mutation guards; origin/body limits; persistent rate limits and proxy trust; outbox non-delivery without configuration; and bootstrap key/password/file-mode recovery. External email delivery, production TLS/proxy configuration, production backup restore, MFA, and production load were not exercised locally.

## Launch additions

See [payments](PAYMENTS.md), the accepted official [Stripe plan](STRIPE-INTEGRATION-PLAN.md), [encrypted off-site backups](BACKUPS.md), [SEO/analytics](SEO-ANALYTICS.md), and the [owner launch proposal](LAUNCH-PLAN.md). New provider features default to disabled. Schema migrations through version4 preserve existing inquiry IDs.

## Customer accounts

Customers can register, confirm their email, sign in and out, choose a new password, change their details and delete the account. Quotes never need an account. Dashboard sign-ins are a separate system with separate tables, cookies and passwords.

- **Real people:** an account exists only after the emailed link is used (24 hours, once). The browser that registered needs only the link; any other browser also needs the password, so nobody can prepare an account under someone else's address. Cloudflare Turnstile checks the register and forgot-password forms. The phone number is optional and not verified.
- **Passwords:** at least 15 characters and no symbol rules, as NIST SP 800-63B-4 and OWASP advise for a password without a second step. Known leaked passwords are refused through Have I Been Pwned, which receives only 5 characters of a fingerprint. The length is `PASSWORD_MIN` in `lib/password.ts`.
- **No clues:** registering, signing in and forgot password answer the same whether or not an address has an account.
- **Limits:** per visitor, per network, per account, and a few account emails an hour to one address. Limits count mostly by who asks, so a stranger cannot easily block a customer. All customer password checks together are capped per minute, which keeps the rest of the site fast.
- **Test shop:** on a local address no email is sent. The page shows the email instead. A public address can never do this.
- **Stored:** name, email and phone are encrypted, and passwords and links are hashed. Deleting an account removes it with its discount, trade request and sign-ins. Requests already sent stay with the store, and older encrypted backups still hold the account.
