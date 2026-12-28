# Owner presentation walkthrough

This is a local redesign proposal. The existing hidepot.net site is unchanged. Product photos, names, and source facts were recovered from its public pages; source URLs are retained in the asset manifest.

## Suggested five-minute demonstration

1. Open the homepage at desktop size. Show the original brand identity, cinematic interior photography, and clear collection/design/showroom navigation.
2. Open Collections. Search for a real product, choose its collection/style, and open its dedicated page. Show original photography, available specifications, related products, and the quote action.
3. Add two products to the selection. Refresh to demonstrate persistence, then open the quote page.
4. Submit a clearly labeled presentation inquiry with fictional test contact information. Show the request reference. Explain that appointment requests are reviewed by staff before being confirmed.
5. Open `/admin`, sign in with the locally generated owner credentials, find the request, and update its status. Show product visibility management and the notification configuration state.
6. Repeat the browse/selection flow at phone width. Show the accessible menu, readable product details, and comfortable form controls.

## Improvements to discuss

- Dedicated, shareable detail pages for every identifiable imported product.
- Searchable, organized collections and persistent product selections.
- A clear path from inspiration to a product-specific inquiry or design request.
- Durable inquiry records, authenticated owner access, request status, product visibility, and audit history.
- Locally hosted imagery, responsive image delivery, restrained JavaScript, and accessible interactions.
- Input validation, origin checks, rate limits, session security, and a Content Security Policy.

## Decisions before launch

Confirm product descriptions, catalog completeness, media permissions, current business details, staff access, privacy copy, notification destination, hosting with persistent storage, backup schedule, and a real email provider. Prices, live inventory, stock counts, business hours, and special offers have not been invented. Payments and automatically confirmed appointments are outside the agreed scope.

See `BACKEND.md` for operational setup and `VALIDATION.md` for the checks actually completed.
