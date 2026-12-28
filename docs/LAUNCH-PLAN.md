# Owner launch proposal

The website is a local presentation. No domain, hosting, mailbox, DNS, SSL configuration, provider backup, analytics property, or live payment account has been purchased or activated.

## Recommended setup

| Service | Recommendation | Current state |
|---|---|---|
| Domain | **thehomeimprovementdepot.com**; alternative **hidimperialvalley.com** | Candidate only. Registry checks returned no registered record; checkout must confirm availability, price and renewal. Owner must approve the name and own the registrar account. |
| Registrar / DNS | Cloudflare Registrar and DNS | Register at checkout-confirmed cost; enable account MFA, renewal and registrar lock. Preserve the existing hidepot.net website and mail until a separately approved migration. |
| Hosting | One paid Render Docker web service, Starter, 1 GB disk at `/app/storage` | `render.yaml` is prepared. No paid service created. SQLite requires a single instance and persistent disk. |
| SSL | Render-managed certificate and HTTPS redirect | Included with custom-domain hosting; do not buy a separate certificate. Validate issuance and renewal on the chosen domain. |
| Store email | Zoho Mail mailbox `hello@thehomeimprovementdepot.com`, with `quotes@` as an alias | Proposed addresses, not provisioned. A full mailbox supports sending and receiving; forwarding alone is insufficient. |
| Staff alerts | Resend using a verified sending subdomain such as `notify.thehomeimprovementdepot.com` | Existing inquiry outbox, bounded retries and owner recovery are implemented; external delivery unverified. |
| Backups | Daily encrypted SQLite snapshot to a private Cloudflare R2 bucket | Implemented worker and verified local restore. Separate backup/data encryption keys. External upload unverified. |
| SEO | Verified-domain indexing, clean canonical URLs, sitemap and source-backed structured data | Implemented. Indexing remains disabled until `DOMAIN_VERIFIED=true` and `INDEX_SITE=true`. |
| Analytics | GA4 with explicit opt-in; private forms, owner and payment pages excluded | Implemented, no real property configured. Disable Enhanced Measurement before activation. |
| Payments | Owner-approved USD quote/deposit through Stripe-hosted Checkout | Test integration implemented; live creation disabled. See the accepted official [Stripe plan](STRIPE-INTEGRATION-PLAN.md). |

## Budget before purchase

Allow **$15–25/month as a planning estimate**, plus domain registration/renewal and card processing. This is a budget allowance, not a provider quote. Render compute and disk, mailbox billing term, taxes, region, traffic and renewal prices must be confirmed in the owner's accounts before purchase. Start with free transactional-email and backup allowances where eligible; do not buy premium add-ons by default.

Use current provider checkout prices: [Render](https://render.com/pricing), [Cloudflare Registrar](https://www.cloudflare.com/products/registrar/), [Zoho Mail](https://www.zoho.com/mail/zohomail-pricing.html), [Resend](https://resend.com/pricing), [R2](https://developers.cloudflare.com/r2/pricing/), and [Stripe](https://stripe.com/pricing). R2 has announced a January 2027 pricing change; verify the applicable subscription date and free allowance. Confirm the final annual/monthly totals before any charge.

## Setup sequence

1. Owner approves the domain and actual checkout totals, and creates or grants access to owner-controlled registrar, hosting, mailbox and merchant accounts. Store billing and bank details in those providers, never this repository or chat.
2. Register the domain, enable MFA/renewal and retain recovery access. Add Render's exact generated domain-validation/DNS targets. Use one canonical host and redirect the alternative host. Do not invent an A record or IP.
3. Deploy the prepared container with its persistent disk. Inject private secrets, initialize the owner account, and verify HTTPS and the actual proxy-replaced single-IP header before accepting inquiries. Leave indexing, payment creation and analytics disabled during staging.
4. Add Zoho's account/region-specific verification, MX and DKIM records. Use one combined SPF record per hostname, incorporating only the actual sending services. Resend supplies its own sending-subdomain records. Introduce DMARC in monitoring mode, then strengthen it after legitimate mail passes. Test incoming/outgoing mail and reply handling.
5. Configure the private R2 bucket and scoped credentials. Keep both encryption keys in separate recovery storage. Enable scheduled jobs in the same disk-attached service; rehearse an encrypted upload/download/restore. After confirming recovery requirements, set an agreed retention lifecycle for this app's backup prefix, proposed 30 days. No deletion policy is applied automatically.
6. Supply the application's Stripe test secret and webhook signing secret through the server's secure environment. OAuth for the Stripe plugin does not inject these into the app. Finish a real sandbox Checkout and signed webhook reconciliation before the store owner approves live activation. Configure receipts, business descriptor and deposit/refund terms.
7. Verify catalog names/photos, store contact details and privacy/retention copy. Add the verified domain to Search Console, enable indexing and submit the sitemap. Configure optional GA4 only after consent and account settings are verified.
8. Verify backup freshness, staff alert delivery, owner recovery, uptime alerts and an agreed rollback rehearsal. Then obtain final owner release approval and publish.

## Operational limits

One persistent SQLite service has deploy interruptions and is not highly available. If the store needs multiple writers, multiple regions or stronger availability, migrate to managed PostgreSQL before scaling. Daily backups imply up to a day of data loss after total volume loss; agree on recovery needs. Retain provider access, encryption keys, source code and a tested recovery procedure outside the running server.

The store's business identity, domain ownership and live merchant account must be verified by the owner. The connected development Stripe sandbox is named Green Key & Company. It must not be presented as the store's live payment account.

## Current launch preparation

The preferred domain is now thehomeimprovementdepot.com. Cloudflare search confirms availability at USD11.17 registration and renewal per year; homeimprovementdepot.com is registered. Prices are not a purchase or reservation. Render workspace My Workspace was explicitly approved. A private source repository is prepared at https://github.com/hanshalili/home-improvement-depot.

Verified starting base prices: Render service USD7/month plus 1GB disk USD0.25/month; one Zoho Mail Lite mailbox USD12/year; domain USD11.17/year. Combined annualized base cost USD110.17, about USD9.18/month equivalent, before taxes and usage. Managed SSL has no separate certificate purchase. R2/Resend can start within applicable free allowances; usage/billing still needs account approval. No paid service, domain or mailbox has been activated.

Production startup now requires explicit first-owner bootstrap on a fresh disk. Provide BOOTSTRAP_OWNER=true, ADMIN_EMAIL and ADMIN_PASSWORD_BASE64 privately. Existing owners are never rotated on restart. Staging must verify mounted-disk writes and a proxy-replaced single-IP header before customer forms are opened.

## Superseding budget decision

The user chose domain cost only and free hosting/email forwarding. The earlier Render/Zoho paid proposal is on hold. Current implementation and account steps are in [CLOUDFLARE-LAUNCH.md](CLOUDFLARE-LAUNCH.md). Forwarding destination was explicitly confirmed as the owner's verified Gmail inbox.
