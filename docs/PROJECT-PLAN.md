# Home Improvement Depot redesign

## Vision
An immersive, practical showroom for Imperial Valley homeowners and contractors. Preserve the store's authentic green/ivory/orange identity and real photography while giving each collection and product room to breathe.

## Architecture
- Next.js App Router + React + TypeScript; server-rendered catalog and product pages.
- Public source import in `data/`; local optimized images in `public/media/`; recorded provenance and repeatable importer.
- Shared product/category contracts in `lib/types.ts`; catalog access in `lib/catalog.ts`.
- Durable Node SQLite backend, migrations, inquiry line items, sessions, rate-limit records, audit trail, notification outbox.
- Protected owner dashboard for inquiries and catalog publication state; no payment or fabricated stock.
- Local first; self-host on a persistent volume for production. Email and production credentials configured separately.

## Ownership and layout
- `app/`, `components/`, `lib/catalog.ts`: storefront, content routes, design system.
- `app/api/`, `app/admin/`, `lib/server/`: backend and owner workspace.
- `scripts/import-site.py`, `data/`, `public/media/`: import and asset provenance.
- `tests/`, `docs/`, root configuration: integration, review, operation, and handoff.

## Milestones
1. Recover media and product relationships; identify source palette and actual business information.
2. Build responsive cinematic homepage, browse/search/filter, collection/product pages, quote selection, contact/about/services.
3. Persist quote/appointment requests; secure owner login and inquiry/product management.
4. Run build/type/lint/API/browser checks, inspect desktop/mobile design, fix findings, prepare owner walkthrough.

## Acceptance criteria
- Every imported identifiable product has a unique working detail route and real image.
- Every public link and primary CTA has a useful destination, no placeholder controls.
- Product selections survive reload and flow into a validated request.
- Requests persist across app restarts and are visible only to authenticated owners.
- Appointments are requested, not falsely booked; email queue state is transparent.
- Unauthenticated reads/updates of owner information are rejected.
- Responsive pages avoid horizontal overflow and respect reduced motion.
- No fabricated prices, reviews, hours, offers, or live inventory claims.
- Source assets and gaps documented; launch dependencies clearly separated from local functionality.

## Operational risks and scale
SQLite requires a persistent disk and one shared database; do not deploy unchanged to ephemeral serverless storage. Move to PostgreSQL when multi-instance writes are needed. Confirm media usage rights, final product copy, staff access, privacy text, and notification provider with the owner before launch. Do not expose this preview as the existing live business website.
