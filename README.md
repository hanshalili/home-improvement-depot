# Home Improvement Depot

A full-stack showroom for exploring home finishes, planning a project, and paying an owner-approved quote.

**[Explore the live website →](https://thehomeimprovementdepot.com)**

![Home Improvement Depot homepage with its original colored logo and showroom photography](docs/previews/home-desktop.png)

<details>
<summary>View the mobile layout</summary>

<img src="docs/previews/home-mobile.png" width="360" alt="Mobile storefront with responsive navigation and product collections">

</details>

## Features

- **128 product pages** across six collections, with original store photography.
- **Shareable filters, sorting, and search** from every page.
- **Saved selections with quantities**, plus quote or design-appointment requests with room details.
- **Photos resized at build time** (`npm run images`), so pages stay light on free hosting.
- **Private staff email alerts** delivered through Cloudflare to a verified inbox.
- **Protected owner workspace** for inquiries, product visibility, and approved payment requests.
- **Stripe hosted Checkout** for fixed-price quotes and deposits, with verified, idempotent webhooks.
- **Responsive, accessible navigation** with keyboard support and reduced-motion behavior.
- **Encrypted inquiries and recovery backups**, plus canonical metadata and a 140-page sitemap.

Payments currently use Stripe's **sandbox**. Real charges require the store's verified live merchant account. Appointment requests require staff confirmation.

## Tech stack

| Layer | Tools |
| --- | --- |
| Interface | Next.js 16, React 19, TypeScript, CSS |
| Backend | Next.js route handlers, Zod, SQLite |
| Live hosting | Cloudflare Workers Free, SQLite Durable Objects, vinext/Vite |
| Payments | Stripe Checkout and signed webhooks |
| Verification | Node.js tests, real workerd, Playwright, axe |

```mermaid
flowchart LR
  Visitor[Visitor] --> App[Next.js storefront on Cloudflare]
  Owner[Authenticated owner] --> App
  App --> Store[Encrypted SQLite Durable Object]
  App --> Checkout[Stripe hosted Checkout]
  Checkout -->|Signed webhook| App
  Store --> Backup[Encrypted recovery export]
```

## Run locally

Requires **Node.js 24+** and npm.

```sh
git clone https://github.com/hanshalili/home-improvement-depot.git
cd home-improvement-depot
npm ci
npm run setup:admin
npm run dev
```

Open [localhost:3000](http://127.0.0.1:3000). The setup command creates local configuration and saves owner credentials privately; follow its output to sign in at `/admin`. Browsing and inquiries work without external service credentials.

Optional configuration is documented in [.env.example](.env.example) and [backend setup](docs/BACKEND.md). Use `npm run stripe:connect` to configure local Stripe **test** credentials securely. Never commit credentials, customer databases, or backups.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run cloudflare:build
```

The latest validation passed **110 backend tests** and checked **all 140 public pages** on the live domain. Desktop/phone workflows, accessibility, owner access, payment retries, and encrypted recovery are covered in [validation evidence](docs/VALIDATION.md).

## Deployment and recovery

The live site uses free Cloudflare hosting, managed SSL, and persistent SQLite storage. Domain email forwards into the owner's existing inbox, and staff alerts use free delivery to that verified destination. Free-tier quotas apply; real payment processing has Stripe transaction fees after live activation.

```sh
npm run cloudflare:build
npm run cloudflare:backup
```

Deployment needs the owner's Cloudflare access and private runtime configuration. See the [deployment and recovery guide](docs/CLOUDFLARE-LAUNCH.md) for the exact deploy command, backup keys, limits, and remaining live-payment setup. The standard Next.js/Node workflow remains available with `npm run build` and `npm run start`.

## Project notes

- [Owner walkthrough](docs/OWNER-PRESENTATION.md)
- [Architecture](docs/PROJECT-PLAN.md)
- [Source media inventory](docs/ASSET-INVENTORY.md)
- [Stripe integration and test results](docs/STRIPE-TEST-RESULT.md)
- [Live Stripe activation](docs/STRIPE-LIVE-ACTIVATION.md)

Store branding, photographs, and product facts come from the original store website. Model-identification limitations are documented in the inventory. This repository has no open-source license granting reuse of those assets.
