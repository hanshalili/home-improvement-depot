# Backend review — 2026-12-27

**Original review rating: 7/10. All three findings below have since been fixed and regression-tested.**

Current verification: 89 backend tests and 36 production browser checks passed, with two device-specific skips. Production activation still depends on real provider, HTTPS/proxy and recovery validation; no unqualified 10/10 production rating is claimed. The findings below retain the original reproduction history; their old line numbers are historical.

The application has a solid foundation for an owner demonstration: persistent requests, transactional line items/outbox creation, server validation, owner authorization, expiring opaque sessions, parameterized SQL, encrypted contact data, and operational scripts. Three reproducible issues and incomplete production operations keep it below a launch-ready rating.

## Findings

### 1. Medium: older unresolved inquiries disappear from the owner workspace

`lib/server/inquiries.ts:77` limits every list to the latest 300 records. `app/admin/workspace.tsx:23` searches and filters only that supplied subset, and there is no pagination or older-record retrieval in the workspace.

**Reproduced in an isolated temporary database:** 301 records were stored, the list returned 300, and the oldest unresolved inquiry was absent. The record remains in storage, but staff cannot find it through the normal dashboard. The dashboard counts also reflect the subset rather than the complete database.

**Recommended change:** server-side pagination, search/status queries, and database-wide summary counts.

### 2. Medium: default rate limiting shares one allowance across visitors

`lib/server/security.ts:6` uses one fixed address when `TRUST_PROXY` is false. This avoids trusting spoofable forwarding headers, but inquiry limits and owner-login limits become global within their respective scopes.

**Reproduced in an isolated temporary database:** requests representing different visitors produced the same bucket; after 12 allowed inquiry attempts, the next visitor received 429. The current local configuration does not enable trusted proxy handling.

**Recommended change:** configure and verify a trusted reverse proxy that replaces forwarding headers, enforce the required production configuration at startup, and use limits appropriate to separate visitors and owner accounts. Do not simply trust arbitrary incoming IP headers.

### 3. Medium: a final-attempt worker crash can leave a notification stuck indefinitely

`lib/server/outbox.ts:17` selects only records with fewer than five attempts. Claiming a record increments attempts and sets `state='sending'` at line 19. If the worker crashes after its fifth claim, the stale record is excluded from every subsequent recovery run.

**Reproduced with a temporary database and a mocked provider:** a stale `sending` record with five attempts remained `sending`, no provider call occurred, and the worker reported one pending record. No external message was sent.

**Recommended change:** explicitly transition exhausted stale leases into a visible terminal failure state, provide an authenticated retry path, and alert staff to failed/stalled delivery.

## Verified strengths

- Customer requests and notification entries commit atomically; identical retries do not duplicate requests.
- Parameterized SQL, bounded validated inputs, streamed body-size limits, origin checks, and a nonce-based Content Security Policy are implemented.
- Owner authorization is enforced on private API routes; sessions expire and are invalidated by logout/password rotation.
- Contact details are encrypted; setup preserves established keys and protects local secret-file permissions.
- Consistent SQLite backup tooling and a health endpoint exist.

## Evidence and scope

- Re-ran all 14 existing backend/API tests: passed.
- Refreshed `npm audit --omit=dev`: zero reported production dependency vulnerabilities.
- The three reproductions above used isolated temporary storage and synthetic data; the store's real preview database was not changed by those checks.
- Reviewed authentication, input handling, data storage, notification processing, owner data access, deployment, backup, and test coverage.
- Existing tests do not cover the three failure scenarios above; add regression tests when applying fixes.

## Production work remaining

The email provider is not configured in the current preview. Real delivery, scheduled queue processing, production TLS/proxy behavior, external monitoring, automated off-host backups, recovery on the chosen host, and load behavior remain to be verified. SQLite is suitable for a properly hosted single-instance store application; it requires persistent storage and a different deployment plan for multiple writers. Its presence alone is not a defect.

**Remediation:** complete. The owner inbox now pages/searches all records with global counts; signed visitor/account/network budgets isolate clients; stale final claims become visible dead letters with authenticated bounded retries. Race, migration, recovery and abuse regressions pass. Independent review also cleared the new payment retry/reconciliation changes. See [current validation](VALIDATION.md) for the remaining external launch checks.
