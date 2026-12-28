# Home Improvement Depot

A website for a home improvement showroom in El Centro, California. Customers browse products, save what they like, and ask for a quote. The store manages those requests from a private dashboard.

**[Visit the live site](https://thehomeimprovementdepot.com)**

![Home Improvement Depot homepage showing a showroom kitchen](docs/previews/home-desktop.png)

<details>
<summary>See it on a phone</summary>

<img src="docs/previews/home-mobile.png" width="320" alt="Homepage on a phone">

</details>

## What it does

| For customers | For the store |
| --- | --- |
| Browse 128 products in six collections | See every request in one private dashboard |
| Save favorites and request a quote | Get an email alert when a request arrives |
| Ask for a design appointment | Show or hide products without a developer |
| Search, sort, and filter by collection, style, or color | Keep customer details encrypted |
| Use it easily on a phone or computer | See the quantities and room details a customer needs |

## How it works

1. A customer picks products and sends a request.
2. The site saves it securely and emails the store.
3. The store signs in, reviews the request, and follows up.

## Where it stands

- **Live:** product pages, quote and appointment requests, the store dashboard, and email alerts.
- **Test mode only:** card payments for approved quotes, built with Stripe. No real money is charged.
- **Test version only, on a developer's computer:** a shop with sizes, a cart, customer accounts, and a discount for each customer. Its prices are samples.
- **In preview, not live:** a new design, a cart on every product, quotes by cart, and a discount level for each customer.
- **Next:** online ordering through Shopify.

## Versions

Every finished step of the website is saved, including newer designs that are not live yet.

- **[See all versions and what changed in each](https://github.com/hanshalili/home-improvement-depot/blob/claude/shop-preview/VERSIONS.md)**
- [Download any version as a ZIP](https://github.com/hanshalili/home-improvement-depot/tags)

## Two-minute demo

1. Open the [live site](https://thehomeimprovementdepot.com) and scroll the homepage.
2. Open [the collections](https://thehomeimprovementdepot.com/products), then a product, and add it to your selection.
3. Open your selection to show the quote request form.
4. Repeat the first two steps on a phone.

## Built with

Next.js, React, and TypeScript, with a SQLite database. It runs on Cloudflare's free plan. The code has 141 automated backend tests.

## Run it yourself

You need [Node.js 24 or newer](https://nodejs.org).

```sh
git clone https://github.com/hanshalili/home-improvement-depot.git
cd home-improvement-depot
npm ci
npm run setup:admin
npm run dev
```

To try the test shop, set `SHOP_PREVIEW=true` in `.env.local` first.

Open [127.0.0.1:3000](http://127.0.0.1:3000). The setup step tells you where to find your dashboard sign-in for `/admin`.

To check the code, run `npm run typecheck`, `npm run lint`, and `npm test`.

## More detail

- [How to hand the site over to its owner](docs/OWNER-HANDOVER.md)
- [How the site is hosted, deployed, and backed up](docs/CLOUDFLARE-LAUNCH.md)
- [How the backend works](docs/BACKEND.md)
- [What was tested](docs/VALIDATION.md)
- [Settings you can change](.env.example)

Store branding, photos, and product facts belong to the store and are not licensed for reuse.
