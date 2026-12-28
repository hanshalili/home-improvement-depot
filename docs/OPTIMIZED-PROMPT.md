# Optimized project prompt

Build an owner-ready redesign of Home Improvement Depot (https://www.hidepot.net) in this workspace. Use the prompt-optimizer, project-architect, super-website-builder, UI/UX, API-contract, and security skills where relevant. Execute the work in verified stages rather than generating one unchecked design.

## Objective and audience

Create a polished, fast, accessible showroom website for homeowners, contractors, and the store owner. Visitors must browse every identifiable imported product, build a quote selection, request an estimate, or request a free kitchen/bathroom design appointment. The owner must have a protected workspace for managing inquiries and product visibility. Appointment submissions are requests, not automatically confirmed bookings.

## Research and identity

Inspect the public source site's home, about, product, and category pages. Recover as many unique relevant photos as reasonably possible, the exact logo, verified business copy, and the original palette. Save media locally with a reproducible importer and source manifest. Preserve product names, model numbers, specifications, and image relationships. Every identifiable product or model should have a stable detail URL. Deduplicate repeated galleries. Record gaps and unsupported categories rather than inventing inventory, prices, discounts, testimonials, hours, or guarantees.

## Visual direction

Study https://www.spacex.com for full-bleed photography, cinematic composition, confident typography, restrained motion, navigation, and strong calls to action. Create an original design tailored to the home-improvement business using forest green, warm ivory, orange, sage, and the recovered logo. Use store imagery, not SpaceX assets. Design purposeful desktop and mobile layouts, keyboard navigation, visible focus, reduced-motion support, meaningful loading/error/empty states, and accessible forms.

## Application

Use current stable Next.js App Router, React, TypeScript, and a concise shared CSS design system. Include home, catalog, each category, each imported product, about, design services, contact/showroom, quote selection, inquiry form, privacy information, and a protected owner dashboard. Add search, relevant filters, persistent client quote selection, image galleries, related products, breadcrumbs, metadata, sitemap, redirects for the original category URLs, and realistic customer flows.

## Backend

Implement durable local SQLite storage using the supported Node runtime, versioned migrations, parameterized SQL, validated APIs, catalog import/seed, stored inquiries with line items, owner session authentication, status updates, product visibility controls, audit events, and a notification outbox. Protect mutation routes with authentication where appropriate, origin checks, request-size limits, rate limiting, validation, and idempotency. Use secure session cookies, established password hashing, environment-managed secrets, and sensible HTTP security headers. Treat customer contact data as private and avoid logging it.

Do not claim to send emails or confirm appointments without a configured provider. Keep optional email delivery explicitly queued/unconfigured until connected. Provide a secure admin setup command without committing credentials. Document local persistent-volume deployment, backups, restoration, and the remaining production integrations. Do not alter the existing live store site or publish publicly unless requested.

## Stages and acceptance gates

1. Research: save source inventory, brand audit, exact optimized prompt, architecture, and implementation plan.
2. Storefront: build a complete reusable page system and verify product/category route coverage against the imported catalog.
3. Backend: demonstrate a customer inquiry persisted in the database and available only after owner sign-in; verify status and catalog visibility updates.
4. Validation: run type checking, lint, production build, meaningful backend integration/security tests, browser tests for browsing/selection/inquiry/admin, and visual checks at desktop/mobile widths. Correct issues and document the evidence and remaining deployment work.

Give concise progress updates at meaningful milestones. Ask only for choices that materially change scope; continue independent work while waiting. The agreed customer workflow is browsing plus quotes/design requests, without online payments.

Deliver a running local preview, complete source, recovered media with provenance, a concise owner demonstration guide, and honest verification results. A "10/10" target means meeting these reviewable acceptance criteria; do not claim perfection or production readiness without evidence.
