# Home Improvement Depot

An owner-ready showroom redesign with a cinematic storefront, 128 source-backed product pages, quote selections, design-appointment requests, and a protected owner workspace.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm run setup:admin
npm run dev
```

Open [the storefront](http://127.0.0.1:3000) and [the owner workspace](http://127.0.0.1:3000/admin). The setup command creates local configuration and credentials; follow its output. Keep `.env.local`, `.local/`, and `storage/` private. See [backend setup](docs/BACKEND.md) for environment variables and recovery requirements.

For the owner presentation, use the optimized production preview:

```sh
npm run build
npm run start
```

The start command assembles Next's standalone server with local public assets, uses the existing database, and binds to this computer's loopback address.

## Review the proposal

- [Optimized prompt](docs/OPTIMIZED-PROMPT.md)
- [Project plan and architecture](docs/PROJECT-PLAN.md)
- [Owner presentation walkthrough](docs/OWNER-PRESENTATION.md)
- [Asset inventory and source limitations](docs/ASSET-INVENTORY.md)
- [Original brand audit](docs/BRAND-AUDIT.md)
- [Validation evidence](docs/VALIDATION.md)
- [Deployment recipe](docs/DEPLOYMENT.md)

The agreed customer flow is browsing and quote/design requests. Payment processing, live stock, invented prices, and automatically confirmed bookings are outside scope. The existing live store website has not been changed.

## Verify

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

## Production model

The application uses SQLite on a persistent disk. Deploy one application instance with a persistent `storage/` volume behind HTTPS, and retain the encryption key with database backups. An ephemeral serverless filesystem is unsuitable for this configuration. PostgreSQL is the next step for multi-instance writes.

```sh
docker build -t hidepot-preview .
docker run --env-file .env.production -p 3000:3000 -v hidepot-storage:/app/storage hidepot-preview
```

Create the owner in the production database before inviting staff, configure the public origin and a real notification provider, and review the launch checklist in [backend documentation](docs/BACKEND.md). Docker execution and external email delivery require their own deployment validation.

## Launch setup

Start with the [owner launch proposal](docs/LAUNCH-PLAN.md), [Stripe integration plan](docs/STRIPE-INTEGRATION-PLAN.md), and [current validation](docs/VALIDATION.md). All89 backend tests and36 production desktop/phone checks pass; two device-specific checks are intentionally skipped. Domain/provider setup remains external and payments stay disabled by default.

## Free Cloudflare deployment

The approved domain-only deployment uses Cloudflare Free with persistent SQLite Durable Objects. See [Cloudflare launch](docs/CLOUDFLARE-LAUNCH.md). The original Next/Node workflow remains available.
