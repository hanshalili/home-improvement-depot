# Search, domain activation and optional analytics

The site has route-specific absolute canonical URLs, social sharing metadata, local business facts, and Product/Breadcrumb JSON-LD. JSON-LD carries the request nonce and escapes `<` before insertion. Catalog markup has no invented prices, offers, inventory, opening hours, reviews, or ratings. Product markup without offers is descriptive; it does not guarantee eligibility for Google's product rich results.

## New domain activation

The new domain has not been selected, purchased, pointed at hosting, or verified. Keep the preview configuration unchanged until the owner chooses it. Set `SITE_URL` and `APP_ORIGIN` to the exact new HTTPS origin after provisioning DNS and TLS. `INDEX_SITE=true` alone does not enable indexing: `DOMAIN_VERIFIED=true` is also required, and the configured SITE_URL must be public HTTPS. These flags are operator attestations after verification, not an automatic claim that ownership has been established.

Until both flags are set, robots disallows crawling, metadata says noindex, and the sitemap is empty. Once enabled, the sitemap includes public pages and published products; it excludes owner/API routes, inquiry forms and payment capability URLs. The old category URLs redirect to their cleaner collection paths.

Verify the chosen domain through the owner's Google Search Console account using the required DNS record, then inspect representative pages and submit `/sitemap.xml`. Also use Google's Rich Results Test and inspect canonical URLs. Do not claim the domain in someone else's account. Google treats canonical tags as a signal rather than a guarantee; see [Google's canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls). Structured business facts follow [Google's local business documentation](https://developers.google.com/search/docs/appearance/structured-data/local-business).

## Analytics setup

Analytics is disabled by default. Supply a valid `GA_MEASUREMENT_ID=G-...` at runtime (or the compatible `NEXT_PUBLIC_GA_MEASUREMENT_ID` build setting) only after the owner creates a GA4 property and agrees on its use. Invalid identifiers are ignored. No tracking request or Google script loads until a visitor explicitly chooses **Allow analytics**. Decline is equally available; preferences can be reopened on public pages and persist in browser storage. If storage fails, tracking remains disabled.

This implements basic opt-in loading: analytics storage is initially denied, advertising storage/user data/personalization stays denied, and automatic page views are disabled in tag configuration. Only an allowlisted public path and a generic page category are sent; query strings, fragments, referrers, inquiry content, names/emails, payment tokens and user identifiers are excluded. No conversion event is emitted from private forms.

**Before activating GA4, disable Enhanced Measurement's automatic history/page changes, form interactions, site search, outbound clicks and downloads in the GA4 web stream.** This application sends only explicit sanitized page views. Google's account-level enhanced measurement must not independently capture URLs or form events. See [manual page-view guidance](https://developers.google.com/analytics/devguides/collection/ga4/views) and [Google consent setup](https://developers.google.com/tag-platform/security/guides/consent).

Owner, inquiry and payment pages do not initialize analytics. Navigating to them from an opted-in public page uses a clean document load to remove the analytics runtime. Preference revocation disables the tag, updates consent, and expires GA cookies at the current host/path. It cannot retroactively delete previously collected provider data; the owner must configure GA retention/access separately. No analytics account has been created or connected during this build.

CSP integration permits only `https://www.googletagmanager.com` for the configured script and `https://www.google-analytics.com` / `https://region1.google-analytics.com` for transport when a valid identifier is configured. There is no wildcard tracker allowlist and no default third-party connection. Domain verification, real Google tracking, Search Console ownership, and public indexing require validation on the actual deployed domain.
