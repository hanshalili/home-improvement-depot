# Saved versions

Each finished step of the website is saved here under a plain name, so going back is easy. Ask Claude to "go back to version 2", or run the command below.

| Version | What it is |
| --- | --- |
| [version-1-live-site](https://github.com/hanshalili/home-improvement-depot/tree/version-1-live-site) | The live website before the shop and the redesign |
| [version-2-test-shop](https://github.com/hanshalili/home-improvement-depot/tree/version-2-test-shop) | Adds search, filters, faster photos, and a test shop with a cart, accounts, and a discount for each customer |
| [version-3-black-redesign](https://github.com/hanshalili/home-improvement-depot/tree/version-3-black-redesign) | New header with search, cart and product menus, and a black design with full-screen photos |
| [version-4-store-colors](https://github.com/hanshalili/home-improvement-depot/tree/version-4-store-colors) | The same new design in the store's own colors: green, peach, rust, and ivory |
| [version-5-live-site](https://github.com/hanshalili/home-improvement-depot/tree/version-5-live-site) | The website customers see at thehomeimprovementdepot.com since December 28, 2026. Same as version 1, plus a form to change the dashboard sign-in |
| [version-6-cart-and-quotes](https://github.com/hanshalili/home-improvement-depot/tree/version-6-cart-and-quotes) | Add to cart on every product, a cart that opens on any page, quote requests, stock status, discount levels, and one price list spreadsheet |
| [version-7-shop-pages](https://github.com/hanshalili/home-improvement-depot/tree/version-7-shop-pages) | Product list with filters for color, size and stock, a list or grid view, simpler product pages, and only the real sizes from our own data |
| [version-8-clear-header](https://github.com/hanshalili/home-improvement-depot/tree/version-8-clear-header) | The header is clear over the first photo and fills in as you scroll |
| [version-9-collection-tiles](https://github.com/hanshalili/home-improvement-depot/tree/version-9-collection-tiles) | Home page collections as large photo tiles like the live site, the green H logo everywhere including the browser tab, and one set of brand colors |

## Go back

```sh
node scripts/versions.mjs restore version-2
```

This puts that version's pages and code back as a new step. Later versions stay saved, so you can also go forward again. Customer requests, accounts, and settings are stored separately and are not changed.

It only changes the copy it is run in. The live website changes only when someone publishes it.
